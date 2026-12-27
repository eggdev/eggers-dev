import * as Applications from '@repo/jobs/contract/applications';
import type { Workplace } from '@repo/jobs/contract/applications';
import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import * as HtmlStealth from '@repo/jobs/service/html-stealth';
import * as HtmlText from '@repo/jobs/service/html-text';
import * as PostingDetails from '@repo/jobs/service/posting-details';
import { Option, Schema } from 'effect';

/**
 * Postings from Greenhouse, Lever and Ashby, read from their public APIs.
 * Workday reads its pages and details in `workday.ts`. Each provider has its own shape and turns it into one
 * `Posting`. A schema checks the shape first, so a board that sends
 * something else is a board the studio cannot read. Every text is cut to
 * its field, and the posting is plain text.
 *
 * The shapes follow the public documentation of each provider:
 *
 * - Greenhouse Job Board API: `GET boards-api.greenhouse.io/v1/boards/<name>/jobs?content=true`
 *   gives `jobs`, each with `id`, `title`, `location.name`, `absolute_url`, `updated_at`,
 *   `departments` and `content`, which is HTML written as entities. The documentation
 *   names `first_published` and `application_deadline` only on one job, but the list
 *   sends them too (checked on four boards, December 2026), so one read a pull suffices.
 *   One job is `.../jobs/<ID>`; with `pay_transparency=true` it adds `pay_input_ranges`,
 *   each with `min_cents`, `max_cents` and `currency_type`.
 * - Lever Postings API: `GET api.lever.co/v0/postings/<name>?mode=json` gives a list, each
 *   with `id`, `text`, `createdAt` in milliseconds, `categories` (`location`, `commitment`,
 *   `department`, `team`), `workplaceType`, `hostedUrl`, `descriptionPlain`, `lists` of
 *   `text` and HTML `content`, `additionalPlain`, and `salaryRange` (`currency`,
 *   `interval`, `min`, `max`) or `salaryDescriptionPlain`. One posting is
 *   `.../postings/<name>/<ID>`. An EU board uses `api.eu.lever.co`.
 * - Ashby Job Postings API: `GET api.ashbyhq.com/posting-api/job-board/<name>?includeCompensation=true`
 *   gives `jobs`, each with `title`, `location`, `department`, `team`, `isListed`,
 *   `isRemote`, `workplaceType`, `employmentType`, `publishedAt`, `descriptionPlain`,
 *   `descriptionHtml`, `jobUrl` and `compensation.compensationTierSummary`. The
 *   documentation names no `id`, so a posting is named by its `id` when there is one, else
 *   by the last part of its `jobUrl`. Ashby has no read of one posting, so the server reads
 *   the board and keeps the one.
 *
 * A detail a board does not give is '' (or false), never a guess.
 */

/** One posting, as each provider gives it to the pull. */
export type Posting = {
  readonly postingId: string;
  readonly title: string;
  readonly place: string;
  readonly url: string;
  readonly posting: string;
  /** The board's own remote mark, or false when it has none. */
  readonly remote: boolean;
  /** When the board says the posting went up, as an ISO time, or ''. */
  readonly postedAt: string;
  /** The last day to apply that the board gives, as an ISO time, or ''. */
  readonly closesAt: string;
  readonly workplace: Workplace | '';
  /** The kind of employment, such as "Full-time", or ''. */
  readonly employment: string;
  readonly department: string;
  /** The pay the board gives, in words, such as "120,000–150,000 USD a year", or ''. */
  readonly pay: string;
  /** Stealth HTML or Unicode prompt-injection alerts caught while parsing the posting. */
  readonly stealthAlerts?: ReadonlyArray<PromptAlert>;
};

const maybe = <S extends Schema.Top>(schema: S) => Schema.optionalKey(Schema.NullOr(schema));

const greenhouseJob = Schema.Struct({
  id: Schema.Union([Schema.Number, Schema.String]),
  title: Schema.String,
  location: maybe(Schema.Struct({ name: maybe(Schema.String) })),
  absolute_url: maybe(Schema.String),
  content: maybe(Schema.String),
  updated_at: maybe(Schema.String),
  first_published: maybe(Schema.String),
  application_deadline: maybe(Schema.String),
  departments: maybe(Schema.Array(Schema.Struct({ name: maybe(Schema.String) }))),
  pay_input_ranges: maybe(
    Schema.Array(
      Schema.Struct({
        min_cents: maybe(Schema.Number),
        max_cents: maybe(Schema.Number),
        currency_type: maybe(Schema.String),
      }),
    ),
  ),
});
const greenhouseBoard = Schema.Struct({ jobs: Schema.Array(greenhouseJob) });

const leverPosting = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  createdAt: maybe(Schema.Number),
  categories: maybe(
    Schema.Struct({
      location: maybe(Schema.String),
      allLocations: maybe(Schema.Array(Schema.String)),
      commitment: maybe(Schema.String),
      department: maybe(Schema.String),
      team: maybe(Schema.String),
    }),
  ),
  salaryRange: maybe(
    Schema.Struct({
      currency: maybe(Schema.String),
      interval: maybe(Schema.String),
      min: maybe(Schema.Number),
      max: maybe(Schema.Number),
    }),
  ),
  salaryDescriptionPlain: maybe(Schema.String),
  workplaceType: maybe(Schema.String),
  hostedUrl: maybe(Schema.String),
  description: maybe(Schema.String),
  descriptionPlain: maybe(Schema.String),
  lists: maybe(Schema.Array(Schema.Struct({ text: Schema.String, content: Schema.String }))),
  additional: maybe(Schema.String),
  additionalPlain: maybe(Schema.String),
});
const leverBoard = Schema.Array(leverPosting);

const ashbyJob = Schema.Struct({
  id: maybe(Schema.String),
  title: Schema.String,
  location: maybe(Schema.String),
  isListed: maybe(Schema.Boolean),
  isRemote: maybe(Schema.Boolean),
  workplaceType: maybe(Schema.String),
  employmentType: maybe(Schema.String),
  department: maybe(Schema.String),
  team: maybe(Schema.String),
  publishedAt: maybe(Schema.String),
  compensation: maybe(
    Schema.Struct({
      compensationTierSummary: maybe(Schema.String),
      scrapeableCompensationSalarySummary: maybe(Schema.String),
    }),
  ),
  descriptionPlain: maybe(Schema.String),
  descriptionHtml: maybe(Schema.String),
  jobUrl: maybe(Schema.String),
});
const ashbyBoard = Schema.Struct({ jobs: Schema.Array(ashbyJob) });

/** A link that a job may keep: a web address, or '' when the board sent none. */
const linkOf = (value: string | null | undefined) =>
  value && Boards.isWebAddress(value) && value.length <= Jobs.jobsLimits.link ? value.trim() : '';

/** An ID that a posting key may hold, or '' when it is not one. */
const idOf = (value: string) => {
  const id = value.trim();
  return Boards.isPostingId(id) ? id : '';
};

const line = (text: string, max: number) => HtmlText.plainText(text, max).replaceAll('\n', ' ');

function posting(fields: Posting): Posting | undefined {
  return fields.postingId === '' || fields.title === '' ? undefined : fields;
}

/** The pay of a Lever posting: its range, else its own words. */
function leverPay(job: typeof leverPosting.Type): string {
  const range = job.salaryRange;
  return (
    PostingDetails.payOf(
      range?.min,
      range?.max,
      range?.currency,
      PostingDetails.leverIntervals[range?.interval ?? ''],
    ) || line(job.salaryDescriptionPlain ?? '', Applications.applicationLimits.pay)
  );
}

/** The ID of an Ashby posting: its `id`, else the last part of its `jobUrl`. */
function ashbyId(job: typeof ashbyJob.Type): string {
  const fromUrl =
    linkOf(job.jobUrl)
      .replace(/[?#].*$/u, '')
      .replace(/\/+$/u, '')
      .split('/')
      .at(-1) ?? '';
  return idOf(job.id ?? fromUrl);
}

const kept = (postings: ReadonlyArray<Posting | undefined>) =>
  postings.filter((item): item is Posting => item !== undefined);

/** What a posting's ID, title, place, metadata, url, and remote mark are, before its body text is read. */
export type PostingHead = {
  readonly postingId: string;
  readonly title: string;
  readonly place: string;
  readonly remote: boolean;
  readonly department: string;
  readonly workplace: Workplace | '';
  readonly postedAt: string;
  readonly closesAt: string;
  readonly pay: string;
  readonly url: string;
};

/**
 * Which postings of a board to read in full. A read of the catalog keeps
 * only those that suit. It sees every listed posting of the board, so it
 * may also note their IDs.
 */
export type KeepPosting = (head: PostingHead) => boolean;

const keepEach: KeepPosting = () => true;

/** Each job of a board that `keep` takes, read in full. The text of a job it leaves is never read. */
function those<J>(
  jobs: ReadonlyArray<J>,
  headOf: (job: J) => PostingHead,
  read: (job: J) => Posting | undefined,
  keep: KeepPosting,
) {
  return kept(
    jobs.map((job) => {
      const head = headOf(job);
      return head.postingId !== '' && head.title !== '' && keep(head) ? read(job) : undefined;
    }),
  );
}

const greenhouseHead = (job: typeof greenhouseJob.Type): PostingHead => {
  const place = line(job.location?.name ?? '', Jobs.jobsLimits.place);
  const range = job.pay_input_ranges?.[0];
  return {
    postingId: idOf(String(job.id)),
    title: line(job.title, Jobs.jobsLimits.title),
    place,
    remote: false,
    department: line(job.departments?.[0]?.name ?? '', Applications.applicationLimits.department),
    workplace: PostingDetails.workplaceOfPlace(place),
    // `updated_at` moves with each edit, so it never stands in for the time a posting went up.
    postedAt: PostingDetails.timeOf(job.first_published),
    closesAt: PostingDetails.timeOf(job.application_deadline),
    pay: range
      ? PostingDetails.payOf(
          range.min_cents === null || range.min_cents === undefined ? null : range.min_cents / 100,
          range.max_cents === null || range.max_cents === undefined ? null : range.max_cents / 100,
          range.currency_type,
        )
      : '',
    url: linkOf(job.absolute_url),
  };
};
const leverHead = (job: typeof leverPosting.Type): PostingHead => ({
  postingId: idOf(job.id),
  title: line(job.text, Jobs.jobsLimits.title),
  place: line(job.categories?.location ?? '', Jobs.jobsLimits.place),
  remote: job.workplaceType === 'remote',
  department: line(
    job.categories?.department ?? job.categories?.team ?? '',
    Applications.applicationLimits.department,
  ),
  workplace: PostingDetails.leverWorkplaces[job.workplaceType ?? ''] ?? '',
  postedAt: PostingDetails.timeOf(job.createdAt),
  closesAt: '',
  pay: leverPay(job),
  url: linkOf(job.hostedUrl),
});
const ashbyHead = (job: typeof ashbyJob.Type): PostingHead => ({
  postingId: ashbyId(job),
  title: line(job.title, Jobs.jobsLimits.title),
  place: line(job.location ?? '', Jobs.jobsLimits.place),
  remote: job.isRemote === true || job.workplaceType === 'Remote',
  department: line(job.department ?? job.team ?? '', Applications.applicationLimits.department),
  workplace:
    PostingDetails.ashbyWorkplaces[job.workplaceType ?? ''] ??
    (job.isRemote === true ? 'Remote' : ''),
  postedAt: PostingDetails.timeOf(job.publishedAt),
  closesAt: '',
  pay: line(
    job.compensation?.compensationTierSummary ??
      job.compensation?.scrapeableCompensationSalarySummary ??
      '',
    Applications.applicationLimits.pay,
  ),
  url: linkOf(job.jobUrl),
});

function fromGreenhouse(job: typeof greenhouseJob.Type): Posting | undefined {
  // The content is HTML written as entities: decode once without stripping stealth Unicode first.
  const parsed = HtmlStealth.extractHtmlWithStealth(HtmlText.decodeRawEntities(job.content ?? ''));
  const stealthAlerts = PromptGuard.mergePromptAlerts(
    PromptRules.extractUnicodeStealth(job.title).alerts,
    parsed.alerts,
  );
  return posting({
    ...greenhouseHead(job),
    posting: parsed.text,
    employment: '',
    ...(stealthAlerts.length > 0 ? { stealthAlerts } : {}),
  });
}

function fromLever(job: typeof leverPosting.Type): Posting | undefined {
  const body = HtmlStealth.leverStealthBody(job);
  return posting({
    ...leverHead(job),
    posting: body.text,
    employment: line(job.categories?.commitment ?? '', Applications.applicationLimits.employment),
    ...(body.alerts.length > 0 ? { stealthAlerts: body.alerts } : {}),
  });
}

function fromAshby(job: typeof ashbyJob.Type): Posting | undefined {
  const body = HtmlStealth.plainOrStealthHtml(job.title, job.descriptionPlain, job.descriptionHtml);
  return posting({
    ...ashbyHead(job),
    posting: body.text,
    employment: PostingDetails.ashbyEmployment[job.employmentType ?? ''] ?? '',
    ...(body.alerts.length > 0 ? { stealthAlerts: body.alerts } : {}),
  });
}

/**
 * The postings of a whole board, from the JSON it sent, or undefined when
 * the JSON is not the shape of its provider. A posting with no ID or no
 * title is left out, and so is one that `keep` does not take: its HTML is
 * never turned into text, which is most of the work of a large board.
 */
const boardReaders: Readonly<
  globalThis.Record<
    Exclude<Board['provider'], 'workday'>,
    (json: unknown, keep: KeepPosting) => ReadonlyArray<Posting> | undefined
  >
> = {
  greenhouse: (json, keep) =>
    Option.getOrUndefined(
      Option.map(Schema.decodeUnknownOption(greenhouseBoard)(json), (value) =>
        those(value.jobs, greenhouseHead, fromGreenhouse, keep),
      ),
    ),
  lever: (json, keep) =>
    Option.getOrUndefined(
      Option.map(Schema.decodeUnknownOption(leverBoard)(json), (value) =>
        those(value, leverHead, fromLever, keep),
      ),
    ),
  ashby: (json, keep) =>
    Option.getOrUndefined(
      Option.map(Schema.decodeUnknownOption(ashbyBoard)(json), (value) =>
        those(
          value.jobs.filter((job) => job.isListed !== false),
          ashbyHead,
          fromAshby,
          keep,
        ),
      ),
    ),
};

export function postingsOf(
  board: Board,
  json: unknown,
  keep: KeepPosting = keepEach,
): ReadonlyArray<Posting> | undefined {
  return board.provider === 'workday' ? undefined : boardReaders[board.provider](json, keep);
}

/**
 * The one posting that a read of one posting sent, or undefined when it is
 * not the shape of its provider. Ashby has no read of one posting, so its
 * JSON is the board, and the posting is the one with the ID.
 */
const postingReaders: Readonly<
  globalThis.Record<
    Exclude<Board['provider'], 'workday'>,
    (board: Board, json: unknown) => Posting | undefined
  >
> = {
  greenhouse: (_board, json) =>
    Option.getOrUndefined(
      Option.flatMap(Schema.decodeUnknownOption(greenhouseJob)(json), (value) =>
        Option.fromUndefinedOr(fromGreenhouse(value)),
      ),
    ),
  lever: (_board, json) =>
    Option.getOrUndefined(
      Option.flatMap(Schema.decodeUnknownOption(leverPosting)(json), (value) =>
        Option.fromUndefinedOr(fromLever(value)),
      ),
    ),
  ashby: (board, json) =>
    postingsOf(board, json)?.find((item) => item.postingId === board.postingId),
};

export function onePostingOf(board: Board, json: unknown): Posting | undefined {
  return board.provider === 'workday' ? undefined : postingReaders[board.provider](board, json);
}
