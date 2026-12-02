import { applicationLimits } from '@repo/jobs/contract/applications';
import type { Workplace } from '@repo/jobs/contract/applications';
import { isWebAddress } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { jobsLimits } from '@repo/jobs/contract/jobs';
import { decodeEntities, plainText, textOf } from '@repo/jobs/service/html-text';
import {
  ashbyEmployment,
  ashbyWorkplaces,
  leverIntervals,
  leverWorkplaces,
  payOf,
  timeOf,
  workplaceOfPlace,
} from '@repo/jobs/service/posting-details';
import { Option, Schema } from 'effect';

/**
 * The postings of the three job boards, read from the JSON of their public
 * APIs. Each provider has its own shape, and each parser turns it into one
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
  value && isWebAddress(value) && value.length <= jobsLimits.link ? value.trim() : '';

/** An ID that a posting key may hold, or '' when it is not one. */
const idOf = (value: string) => {
  const id = value.trim();
  return /^[A-Za-z0-9._-]{1,100}$/u.test(id) ? id : '';
};

const line = (text: string, max: number) => plainText(text, max).replaceAll('\n', ' ');

function posting(fields: Posting): Posting | undefined {
  return fields.postingId === '' || fields.title === '' ? undefined : fields;
}

function fromGreenhouse(job: typeof greenhouseJob.Type): Posting | undefined {
  const place = line(job.location?.name ?? '', jobsLimits.place);
  const range = job.pay_input_ranges?.[0];
  return posting({
    postingId: idOf(String(job.id)),
    title: line(job.title, jobsLimits.title),
    place,
    url: linkOf(job.absolute_url),
    // The content is HTML written as entities: decode it once to get the HTML.
    posting: textOf(decodeEntities(job.content ?? '')),
    remote: false,
    // `updated_at` moves with each edit, so it never stands in for the time a posting went up.
    postedAt: timeOf(job.first_published),
    closesAt: timeOf(job.application_deadline),
    workplace: workplaceOfPlace(place),
    employment: '',
    department: line(job.departments?.[0]?.name ?? '', applicationLimits.department),
    pay: range
      ? payOf(
          range.min_cents === null || range.min_cents === undefined ? null : range.min_cents / 100,
          range.max_cents === null || range.max_cents === undefined ? null : range.max_cents / 100,
          range.currency_type,
        )
      : '',
  });
}

/** The pay of a Lever posting: its range, else its own words. */
function leverPay(job: typeof leverPosting.Type): string {
  const range = job.salaryRange;
  return (
    payOf(range?.min, range?.max, range?.currency, leverIntervals[range?.interval ?? '']) ||
    line(job.salaryDescriptionPlain ?? '', applicationLimits.pay)
  );
}

function fromLever(job: typeof leverPosting.Type): Posting | undefined {
  const lists = (job.lists ?? []).map((item) => `${item.text}\n${textOf(item.content)}`);
  const description = job.descriptionPlain ?? textOf(job.description ?? '');
  return posting({
    postingId: idOf(job.id),
    title: line(job.text, jobsLimits.title),
    place: line(job.categories?.location ?? '', jobsLimits.place),
    url: linkOf(job.hostedUrl),
    posting: plainText([description, ...lists, job.additionalPlain ?? ''].join('\n\n')),
    remote: job.workplaceType === 'remote',
    postedAt: timeOf(job.createdAt),
    closesAt: '',
    workplace: leverWorkplaces[job.workplaceType ?? ''] ?? '',
    employment: line(job.categories?.commitment ?? '', applicationLimits.employment),
    department: line(
      job.categories?.department ?? job.categories?.team ?? '',
      applicationLimits.department,
    ),
    pay: leverPay(job),
  });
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

function fromAshby(job: typeof ashbyJob.Type): Posting | undefined {
  if (job.isListed === false) {
    return undefined;
  }
  const url = linkOf(job.jobUrl);
  return posting({
    postingId: ashbyId(job),
    title: line(job.title, jobsLimits.title),
    place: line(job.location ?? '', jobsLimits.place),
    url,
    posting: job.descriptionPlain
      ? plainText(job.descriptionPlain)
      : textOf(job.descriptionHtml ?? ''),
    remote: job.isRemote === true || job.workplaceType === 'Remote',
    postedAt: timeOf(job.publishedAt),
    closesAt: '',
    workplace: ashbyWorkplaces[job.workplaceType ?? ''] ?? (job.isRemote === true ? 'Remote' : ''),
    employment: ashbyEmployment[job.employmentType ?? ''] ?? '',
    department: line(job.department ?? job.team ?? '', applicationLimits.department),
    pay: line(
      job.compensation?.compensationTierSummary ??
        job.compensation?.scrapeableCompensationSalarySummary ??
        '',
      applicationLimits.pay,
    ),
  });
}

const kept = (postings: ReadonlyArray<Posting | undefined>) =>
  postings.filter((item): item is Posting => item !== undefined);

/** What a posting's ID, title, place and remote mark are, before its text is read. */
export type PostingHead = {
  readonly postingId: string;
  readonly title: string;
  readonly place: string;
  readonly remote: boolean;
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
  return kept(jobs.map((job) => (keep(headOf(job)) ? read(job) : undefined)));
}

const greenhouseHead = (job: typeof greenhouseJob.Type): PostingHead => ({
  postingId: idOf(String(job.id)),
  title: job.title,
  place: job.location?.name ?? '',
  remote: false,
});
const leverHead = (job: typeof leverPosting.Type): PostingHead => ({
  postingId: idOf(job.id),
  title: job.text,
  place: job.categories?.location ?? '',
  remote: job.workplaceType === 'remote',
});
const ashbyHead = (job: typeof ashbyJob.Type): PostingHead => ({
  postingId: ashbyId(job),
  title: job.title,
  place: job.location ?? '',
  remote: job.isRemote === true || job.workplaceType === 'Remote',
});

/**
 * The postings of a whole board, from the JSON it sent, or undefined when
 * the JSON is not the shape of its provider. A posting with no ID or no
 * title is left out, and so is one that `keep` does not take: its HTML is
 * never turned into text, which is most of the work of a large board.
 */
export function postingsOf(
  board: Board,
  json: unknown,
  keep: KeepPosting = keepEach,
): ReadonlyArray<Posting> | undefined {
  switch (board.provider) {
    case 'greenhouse': {
      return Option.getOrUndefined(
        Option.map(Schema.decodeUnknownOption(greenhouseBoard)(json), (value) =>
          those(value.jobs, greenhouseHead, fromGreenhouse, keep),
        ),
      );
    }
    case 'lever': {
      return Option.getOrUndefined(
        Option.map(Schema.decodeUnknownOption(leverBoard)(json), (value) =>
          those(value, leverHead, fromLever, keep),
        ),
      );
    }
    case 'ashby': {
      return Option.getOrUndefined(
        Option.map(Schema.decodeUnknownOption(ashbyBoard)(json), (value) =>
          those(
            value.jobs.filter((job) => job.isListed !== false),
            ashbyHead,
            fromAshby,
            keep,
          ),
        ),
      );
    }
  }
}

/**
 * The one posting that a read of one posting sent, or undefined when it is
 * not the shape of its provider. Ashby has no read of one posting, so its
 * JSON is the board, and the posting is the one with the ID.
 */
export function onePostingOf(board: Board, json: unknown): Posting | undefined {
  switch (board.provider) {
    case 'greenhouse': {
      return Option.getOrUndefined(
        Option.flatMap(Schema.decodeUnknownOption(greenhouseJob)(json), (value) =>
          Option.fromUndefinedOr(fromGreenhouse(value)),
        ),
      );
    }
    case 'lever': {
      return Option.getOrUndefined(
        Option.flatMap(Schema.decodeUnknownOption(leverPosting)(json), (value) =>
          Option.fromUndefinedOr(fromLever(value)),
        ),
      );
    }
    case 'ashby': {
      return postingsOf(board, json)?.find((item) => item.postingId === board.postingId);
    }
  }
}

/** The address of the public API that lists the postings of a board. Only these hosts are read. */
export function boardApiUrl(board: Board): string {
  const name = encodeURIComponent(board.name);
  switch (board.provider) {
    case 'greenhouse': {
      return `https://boards-api.greenhouse.io/v1/boards/${name}/jobs?content=true&pay_transparency=true`;
    }
    case 'lever': {
      return `https://${board.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${name}?mode=json`;
    }
    case 'ashby': {
      return `https://api.ashbyhq.com/posting-api/job-board/${name}?includeCompensation=true`;
    }
  }
}

/** The address of the public API that gives the one posting a link names. */
export function postingApiUrl(board: Board): string {
  const name = encodeURIComponent(board.name);
  const id = encodeURIComponent(board.postingId);
  switch (board.provider) {
    case 'greenhouse': {
      return `https://boards-api.greenhouse.io/v1/boards/${name}/jobs/${id}?pay_transparency=true`;
    }
    case 'lever': {
      return `https://${board.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${name}/${id}?mode=json`;
    }
    case 'ashby': {
      return boardApiUrl(board);
    }
  }
}
