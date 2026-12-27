import type { Board } from '@repo/jobs/contract/boards';
import * as BoardUrls from '@repo/jobs/service/board-urls';
import * as Postings from '@repo/jobs/service/postings';
import type { KeepPosting, Posting } from '@repo/jobs/service/postings';
import * as Workday from '@repo/jobs/service/workday';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import { Context, Effect, Layer } from 'effect';
import type { Duration } from 'effect';

/**
 * The job boards, as the pull reads them: the postings of one board, or one
 * posting. The live Layer calls the public API of each provider over https.
 * The Test Layer in `testing/` answers from invented boards, so no test
 * calls the network.
 */
export class JobBoards extends Context.Service<
  JobBoards,
  {
    /** The postings of a board. With `keep`, only those it takes, the rest never read in full. */
    readonly readBoard: (
      board: Board,
      keep?: KeepPosting,
    ) => Effect.Effect<ReadonlyArray<Posting>, BoardUnread>;
    readonly readPosting: (board: Board) => Effect.Effect<Posting, BoardUnread>;
  }
>()('jobs/JobBoards') {}

/** How long a board may take to answer. */
const answerWithin = '10 seconds';
/** The largest answer the server reads. A larger one is not a board the studio can read. */
const largestAnswer = 10_000_000;
/** The client name the server sends. It names no person and no project. */
const userAgent = 'job-board-reader/1.0';

const unread = (problem: BoardUnread['problem'], detail: string) =>
  new BoardUnread({ problem, detail });

/** The problem of an answer that is not a success, by its HTTP status. */
function problemOfStatus(status: number): BoardUnread['problem'] {
  if (status === 404 || status === 410) {
    return 'gone';
  }
  return status >= 500 || status === 429 ? 'no-answer' : 'unreadable';
}

function limitedText(response: Response, url: string) {
  return Effect.acquireUseRelease(
    Effect.sync(() => response.body?.getReader()),
    (reader) =>
      Effect.gen(function* () {
        if (!reader) {
          return '';
        }
        const decoder = new TextDecoder();
        let size = 0;
        let text = '';
        while (true) {
          const chunk = yield* Effect.tryPromise({
            try: () => reader.read(),
            catch: (cause) =>
              unread('no-answer', `The answer of ${url} broke off: ${String(cause)}`),
          });
          if (chunk.done) {
            return text + decoder.decode();
          }
          size += chunk.value.byteLength;
          if (size > largestAnswer) {
            return yield* unread('unreadable', `${url} sent more than ${largestAnswer} bytes.`);
          }
          text += decoder.decode(chunk.value, { stream: true });
        }
      }),
    (reader) =>
      reader
        ? Effect.forkChild(Effect.promise(() => reader.cancel()).pipe(Effect.ignoreCause), {
            // Start cancellation without letting a stalled body hold up the request's timeout.
            startImmediately: true,
          }).pipe(Effect.asVoid)
        : Effect.void,
  );
}

/**
 * Reads the JSON at one address of a provider's API: one request, no retry,
 * a time limit, no redirect and a size limit. The address is built from a
 * board name, on the fixed host of its provider.
 */
export function readJson(
  url: string,
  headers: globalThis.Record<string, string> = {},
  within: Duration.Input = answerWithin,
  body?: string,
) {
  return Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: (signal) =>
        fetch(url, {
          signal,
          redirect: 'manual',
          headers: { accept: 'application/json', 'user-agent': userAgent, ...headers },
          ...(body === undefined ? {} : { method: 'POST', body }),
        }),
      catch: (cause) => unread('no-answer', `The request to ${url} failed: ${String(cause)}`),
    });
    if (response.status >= 300 && response.status < 400) {
      return yield* unread('unreadable', `${url} answered a redirect, ${response.status}.`);
    }
    if (!response.ok) {
      return yield* unread(problemOfStatus(response.status), `${url} answered ${response.status}.`);
    }
    const length = Number(response.headers.get('content-length') ?? '0');
    if (length > largestAnswer) {
      return yield* unread('unreadable', `${url} sent ${length} bytes.`);
    }
    const text = yield* limitedText(response, url);
    return yield* Effect.try({
      try: (): unknown => JSON.parse(text),
      catch: () => unread('unreadable', `${url} sent something that is not JSON.`),
    });
  }).pipe(
    Effect.timeoutOrElse({
      duration: within,
      orElse: () => Effect.fail(unread('no-answer', `${url} did not answer in time.`)),
    }),
  );
}

const readWorkdayJson = (url: string, body?: string) =>
  readJson(
    url,
    body === undefined ? {} : { 'content-type': 'application/json' },
    answerWithin,
    body,
  );

/** The job boards through the public API of each provider. */
export const JobBoardsLive = Layer.succeed(JobBoards)({
  readBoard: (board, keep) =>
    board.provider === 'workday'
      ? Workday.readBoard(board, readWorkdayJson, keep)
      : readJson(BoardUrls.boardApiUrl(board)).pipe(
          Effect.flatMap((json) => {
            const postings = Postings.postingsOf(board, json, keep);
            return postings
              ? Effect.succeed(postings)
              : Effect.fail(
                  unread('unreadable', `The board ${board.name} is not in the shape of its API.`),
                );
          }),
        ),
  readPosting: (board) =>
    board.provider === 'workday'
      ? Workday.readPosting(board, readWorkdayJson)
      : readJson(BoardUrls.postingApiUrl(board)).pipe(
          Effect.flatMap((json) => {
            const posting = Postings.onePostingOf(board, json);
            return posting
              ? Effect.succeed(posting)
              : Effect.fail(
                  unread(
                    board.provider === 'ashby' ? 'gone' : 'unreadable',
                    `No posting ${board.postingId} on ${board.name}.`,
                  ),
                );
          }),
        ),
});
