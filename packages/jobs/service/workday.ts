import * as Applications from '@repo/jobs/contract/applications';
import type { Workplace } from '@repo/jobs/contract/applications';
import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as BoardUrls from '@repo/jobs/service/board-urls';
import * as HtmlStealth from '@repo/jobs/service/html-stealth';
import * as HtmlText from '@repo/jobs/service/html-text';
import * as PostingDetails from '@repo/jobs/service/posting-details';
import type { KeepPosting, Posting } from '@repo/jobs/service/postings';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import { Clock, Effect, Option, Schema } from 'effect';

const pageSize = 20;
const pageLimit = 5;
const detailLimit = 20;
const detailConcurrency = 4;
const dayMs = 86_400_000;

const optionalText = Schema.optionalKey(Schema.NullOr(Schema.String));
const fields = {
  title: Schema.String,
  locationsText: optionalText,
  location: optionalText,
  additionalLocations: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
  postedOn: optionalText,
  startDate: optionalText,
  endDate: optionalText,
  remoteType: optionalText,
  timeType: optionalText,
};
const summary = Schema.Struct({ ...fields, externalPath: Schema.String });
const detail = Schema.Struct({
  jobPostingInfo: Schema.Struct({
    ...fields,
    externalUrl: optionalText,
    jobDescription: optionalText,
  }),
});
const page = Schema.Struct({ total: Schema.Int, jobPostings: Schema.Array(Schema.Unknown) });

type Listing = typeof detail.Type.jobPostingInfo;
type ReadJson = (url: string, body?: string) => Effect.Effect<unknown, BoardUnread>;

const relativeDays = new Map([
  ['posted today', 0],
  ['posted yesterday', 1],
]);

function postedAt(listing: Listing, now: number): string {
  const iso = /^\d{4}-\d{2}-\d{2}(?:$|T)/u.test(listing.startDate ?? '')
    ? PostingDetails.timeOf(listing.startDate)
    : '';
  if (iso) {
    return iso;
  }
  const label = listing.postedOn?.trim() ?? '';
  const relative = /^Posted (\d{1,4})\+? Days? Ago$/iu.exec(label)?.[1];
  const days = Number(relative ?? relativeDays.get(label.toLowerCase()));
  // Relative labels describe a calendar day. For "30+", Workday's last known day is 30 days ago.
  return PostingDetails.timeOf(Math.floor(now / dayMs) * dayMs - days * dayMs);
}

const workplaces = new Map<string, Workplace>([
  ['remote', 'Remote'],
  ['hybrid', 'Hybrid'],
  ['onsite', 'On-site'],
  ['on-site', 'On-site'],
  ['on site', 'On-site'],
]);

const employmentTypes = new Map([
  ['full time', 'Full-time'],
  ['full-time', 'Full-time'],
  ['part time', 'Part-time'],
  ['part-time', 'Part-time'],
]);

const line = (text: string, max: number) => HtmlText.plainText(text, max).replaceAll('\n', ' ');

function employmentOf(value: string | null | undefined): string {
  const text = line(value ?? '', Applications.applicationLimits.employment);
  return employmentTypes.get(text.toLowerCase()) ?? text;
}

function urlOf(board: Board, externalUrl: string | null | undefined): string {
  if (
    externalUrl &&
    /^https:\/\//iu.test(externalUrl) &&
    externalUrl.length <= Jobs.jobsLimits.link
  ) {
    const linked = Boards.boardOf(externalUrl);
    if (
      linked?.provider === 'workday' &&
      linked.name === board.name &&
      linked.postingId === board.postingId
    ) {
      const url = new URL(externalUrl);
      return url.origin + url.pathname;
    }
  }
  return Boards.postingUrlOf(board, board.postingId);
}

function placeOf(listing: Listing): string {
  const places = [listing.location || listing.locationsText, ...(listing.additionalLocations ?? [])]
    .map((place) => line(place ?? '', Jobs.jobsLimits.place))
    .filter(Boolean);
  return [...new Set(places)].join('; ').slice(0, Jobs.jobsLimits.place);
}

function postingOf(
  board: Board,
  listing: Listing,
  now: number,
  fallback?: Posting,
): Posting | undefined {
  const title = line(listing.title, Jobs.jobsLimits.title);
  if (title === '') {
    return undefined;
  }
  const place = placeOf(listing) || fallback?.place || '';
  const workplace =
    workplaces.get(listing.remoteType?.trim().toLowerCase() ?? '') ||
    fallback?.workplace ||
    PostingDetails.workplaceOfPlace(place);
  const body = HtmlStealth.plainOrStealthHtml(listing.title, undefined, listing.jobDescription);
  return {
    postingId: board.postingId,
    title,
    place,
    url: urlOf(board, listing.externalUrl),
    posting: body.text,
    remote: workplace === 'Remote',
    postedAt: postedAt(listing, now) || fallback?.postedAt || '',
    closesAt: PostingDetails.timeOf(listing.endDate) || fallback?.closesAt || '',
    workplace,
    employment: employmentOf(listing.timeType) || fallback?.employment || '',
    department: '',
    pay: '',
    ...(body.alerts.length > 0 ? { stealthAlerts: body.alerts } : {}),
  };
}

function detailAt(board: Board, read: ReadJson, now: number, fallback?: Posting) {
  return Effect.gen(function* () {
    const url = BoardUrls.postingApiUrl(board);
    if (!url) {
      return yield* new BoardUnread({
        problem: 'unreadable',
        detail: 'Invalid Workday posting path.',
      });
    }
    const json = yield* read(url);
    const value = Option.getOrUndefined(Schema.decodeUnknownOption(detail)(json));
    const posting = value && postingOf(board, value.jobPostingInfo, now, fallback);
    return (
      posting ??
      (yield* new BoardUnread({
        problem: 'unreadable',
        detail: `Workday did not send posting details for ${board.name}.`,
      }))
    );
  });
}

/** Read a single posting through its Workday detail endpoint. */
export function readPosting(board: Board, read: ReadJson) {
  return Clock.currentTimeMillis.pipe(Effect.flatMap((now) => detailAt(board, read, now)));
}

/** Read the first five Workday pages, with a bounded number of detail requests for matches. */
export function readBoard(board: Board, read: ReadJson, keep?: KeepPosting) {
  return Effect.gen(function* () {
    const url = BoardUrls.boardApiUrl(board);
    if (!url) {
      return yield* new BoardUnread({ problem: 'unreadable', detail: 'Invalid Workday board.' });
    }
    const now = yield* Clock.currentTimeMillis;
    const seen = new Set<string>();
    const kept: Posting[] = [];
    for (let offset = 0; offset < pageSize * pageLimit; offset += pageSize) {
      const json = yield* read(
        url,
        JSON.stringify({ appliedFacets: {}, limit: pageSize, offset, searchText: '' }),
      );
      const value = Option.getOrUndefined(Schema.decodeUnknownOption(page)(json));
      if (!value || value.total < 0) {
        return yield* new BoardUnread({
          problem: 'unreadable',
          detail: `Workday did not send a page of jobs for ${board.name}.`,
        });
      }
      for (const row of value.jobPostings.slice(0, pageSize)) {
        const item = Option.getOrUndefined(Schema.decodeUnknownOption(summary)(row));
        const postingId = item && Boards.workdayPostingPathOf(item.externalPath);
        if (item && postingId && !seen.has(postingId)) {
          const posting = postingOf({ ...board, postingId }, item, now);
          if (posting) {
            seen.add(postingId);
            if (!keep || keep(posting)) {
              kept.push(posting);
            }
          }
        }
      }
      const count = value.jobPostings.length;
      if (count < pageSize || offset + count >= value.total) {
        break;
      }
    }
    const detailed = yield* Effect.forEach(
      kept.slice(0, detailLimit),
      (posting) =>
        detailAt({ ...board, postingId: posting.postingId }, read, now, posting).pipe(
          Effect.catch(() => Effect.succeed(posting)),
        ),
      { concurrency: detailConcurrency },
    );
    return [...detailed, ...kept.slice(detailLimit)];
  });
}
