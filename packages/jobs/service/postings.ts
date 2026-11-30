import { isWebAddress } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { jobsLimits } from '@repo/jobs/contract/jobs';
import { decodeEntities, plainText, textOf } from '@repo/jobs/service/html-text';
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
 *   gives `jobs`, each with `id`, `title`, `location.name`, `absolute_url` and `content`,
 *   which is HTML written as entities. One job is `.../jobs/<ID>`.
 * - Lever Postings API: `GET api.lever.co/v0/postings/<name>?mode=json` gives a list, each
 *   with `id`, `text`, `categories.location`, `workplaceType`, `hostedUrl`,
 *   `descriptionPlain`, `lists` of `text` and HTML `content`, and `additionalPlain`.
 *   One posting is `.../postings/<name>/<ID>`. An EU board uses `api.eu.lever.co`.
 * - Ashby Job Postings API: `GET api.ashbyhq.com/posting-api/job-board/<name>` gives `jobs`,
 *   each with `title`, `location`, `isListed`, `isRemote`, `descriptionPlain`,
 *   `descriptionHtml` and `jobUrl`. The documentation names no `id`, so a posting is named
 *   by its `id` when there is one, else by the last part of its `jobUrl`. Ashby has no
 *   read of one posting, so the server reads the board and keeps the one.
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
};

const maybe = <S extends Schema.Top>(schema: S) => Schema.optionalKey(Schema.NullOr(schema));

const greenhouseJob = Schema.Struct({
  id: Schema.Union([Schema.Number, Schema.String]),
  title: Schema.String,
  location: maybe(Schema.Struct({ name: maybe(Schema.String) })),
  absolute_url: maybe(Schema.String),
  content: maybe(Schema.String),
});
const greenhouseBoard = Schema.Struct({ jobs: Schema.Array(greenhouseJob) });

const leverPosting = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  categories: maybe(
    Schema.Struct({
      location: maybe(Schema.String),
      allLocations: maybe(Schema.Array(Schema.String)),
    }),
  ),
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
  return posting({
    postingId: idOf(String(job.id)),
    title: line(job.title, jobsLimits.title),
    place,
    url: linkOf(job.absolute_url),
    // The content is HTML written as entities: decode it once to get the HTML.
    posting: textOf(decodeEntities(job.content ?? '')),
    remote: false,
  });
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
  });
}

function fromAshby(job: typeof ashbyJob.Type): Posting | undefined {
  if (job.isListed === false) {
    return undefined;
  }
  const url = linkOf(job.jobUrl);
  const fromUrl =
    url
      .replace(/[?#].*$/u, '')
      .replace(/\/+$/u, '')
      .split('/')
      .at(-1) ?? '';
  return posting({
    postingId: idOf(job.id ?? fromUrl),
    title: line(job.title, jobsLimits.title),
    place: line(job.location ?? '', jobsLimits.place),
    url,
    posting: job.descriptionPlain
      ? plainText(job.descriptionPlain)
      : textOf(job.descriptionHtml ?? ''),
    remote: job.isRemote === true || job.workplaceType === 'Remote',
  });
}

const kept = (postings: ReadonlyArray<Posting | undefined>) =>
  postings.filter((item): item is Posting => item !== undefined);

/**
 * The postings of a whole board, from the JSON it sent, or undefined when
 * the JSON is not the shape of its provider. A posting with no ID or no
 * title is left out.
 */
export function postingsOf(board: Board, json: unknown): ReadonlyArray<Posting> | undefined {
  switch (board.provider) {
    case 'greenhouse': {
      return Option.getOrUndefined(
        Option.map(Schema.decodeUnknownOption(greenhouseBoard)(json), (value) =>
          kept(value.jobs.map(fromGreenhouse)),
        ),
      );
    }
    case 'lever': {
      return Option.getOrUndefined(
        Option.map(Schema.decodeUnknownOption(leverBoard)(json), (value) =>
          kept(value.map(fromLever)),
        ),
      );
    }
    case 'ashby': {
      return Option.getOrUndefined(
        Option.map(Schema.decodeUnknownOption(ashbyBoard)(json), (value) =>
          kept(value.jobs.map(fromAshby)),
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
      return `https://boards-api.greenhouse.io/v1/boards/${name}/jobs?content=true`;
    }
    case 'lever': {
      return `https://${board.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${name}?mode=json`;
    }
    case 'ashby': {
      return `https://api.ashbyhq.com/posting-api/job-board/${name}`;
    }
  }
}

/** The address of the public API that gives the one posting a link names. */
export function postingApiUrl(board: Board): string {
  const name = encodeURIComponent(board.name);
  const id = encodeURIComponent(board.postingId);
  switch (board.provider) {
    case 'greenhouse': {
      return `https://boards-api.greenhouse.io/v1/boards/${name}/jobs/${id}`;
    }
    case 'lever': {
      return `https://${board.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${name}/${id}?mode=json`;
    }
    case 'ashby': {
      return boardApiUrl(board);
    }
  }
}
