import * as Access from '@repo/access/service/access';
import * as Access2 from '@repo/access/testing/access';
import * as Bank from '@repo/bank/contract/bank';
import * as Bank2 from '@repo/bank/testing/bank';
import * as Actor from '@repo/identity/testing/actor';
import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as ServerServer from '@repo/jobs/runtime/server.server';
import * as ApplyGuide from '@repo/jobs/service/apply-guide';
import type { CareersPageFetchError } from '@repo/jobs/service/apply-guide';
import * as BoardUrls from '@repo/jobs/service/board-urls';
import * as Catalog2 from '@repo/jobs/service/catalog';
import type { CatalogBoard } from '@repo/jobs/service/catalog';
import * as DirectoryBoards2 from '@repo/jobs/service/directory-boards';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import * as HackerNews2 from '@repo/jobs/service/hacker-news';
import type { HnThread } from '@repo/jobs/service/hacker-news';
import type { HnComment } from '@repo/jobs/service/hn-comments';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import * as Pangram2 from '@repo/jobs/service/pangram';
import type { PangramCheck } from '@repo/jobs/service/pangram';
import * as Postings from '@repo/jobs/service/postings';
import * as Workday from '@repo/jobs/service/workday';
import * as XPosts2 from '@repo/jobs/service/x-posts';
import type { XPost } from '@repo/jobs/service/x-posts';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import { PangramFailed } from '@repo/jobs/types/pangram-failed';
import type { PangramProblem } from '@repo/jobs/types/pangram-failed';
import type { DecisionModel } from '@repo/model/service/decision-model';
import type { Model } from '@repo/model/service/model';
import * as Decision from '@repo/model/testing/decision';
import * as Model2 from '@repo/model/testing/model';
import * as Profile from '@repo/profile/contract/profile';
import * as Profile2 from '@repo/profile/testing/profile';
import * as EventLog from '@repo/sync/service/event-log';
import * as Jobs2 from '@repo/sync/service/jobs';
import * as Database from '@repo/sync/testing/database';
import { Effect, Layer } from 'effect';
import type { Duration } from 'effect';

/**
 * Invented job boards for tests. Each board answers the JSON of its
 * provider's API, which the real parsers read, or one problem. A test
 * changes a board between two pulls, such as a posting that leaves it. No
 * test calls the network.
 */
export type FakeBoards = {
  /** Sets what the board of a link answers: the JSON of its provider, or a problem. */
  readonly answer: (link: string, json: unknown) => void;
  readonly fail: (link: string, problem: BoardUnread['problem']) => void;
  /** How many reads each board had, by link. */
  readonly reads: Map<string, number>;
  /** The most reads that ran at once, when the boards answer after `latency`. */
  readonly peak: { atOnce: number };
};

function keyOf(board: Board) {
  if (board.provider === 'workday') {
    return board.postingId ? BoardUrls.postingApiUrl(board) : BoardUrls.boardApiUrl(board);
  }
  return `${board.provider}:${board.eu ? 'eu:' : ''}${board.name}`;
}

function boardKey(link: string) {
  const board = Boards.boardOf(link);
  if (!board) {
    throw new Error(`The link ${link} names no supported board.`);
  }
  return keyOf(board);
}

/**
 * A set of invented boards, empty until a test answers one. An unknown board
 * is gone. With `latency`, each board answers after that wait, so a test
 * sees how many reads run at once.
 */
export function fakeBoards(
  latency?: Duration.Input,
): FakeBoards & { readonly layer: Layer.Layer<JobBoards2.JobBoards> } {
  const answers = new Map<string, { json: unknown } | { problem: BoardUnread['problem'] }>();
  const reads = new Map<string, number>();
  const peak = { atOnce: 0 };
  let running = 0;
  const answerOf = (key: string): Effect.Effect<unknown, BoardUnread> => {
    const answer = answers.get(key);
    if (!answer) {
      return Effect.fail(new BoardUnread({ problem: 'gone', detail: `No fake board ${key}.` }));
    }
    return 'problem' in answer
      ? Effect.fail(
          new BoardUnread({ problem: answer.problem, detail: `The fake board ${key} fails.` }),
        )
      : Effect.succeed(answer.json);
  };
  const jsonOf = (key: string): Effect.Effect<unknown, BoardUnread> =>
    Effect.suspend(() => {
      reads.set(key, (reads.get(key) ?? 0) + 1);
      if (latency === undefined) {
        return answerOf(key);
      }
      return Effect.acquireUseRelease(
        Effect.sync(() => {
          running += 1;
          peak.atOnce = Math.max(peak.atOnce, running);
        }),
        () => Effect.andThen(Effect.sleep(latency), answerOf(key)),
        () =>
          Effect.sync(() => {
            running -= 1;
          }),
      );
    });
  const unreadable = new BoardUnread({
    problem: 'unreadable',
    detail: 'Not the shape of the API.',
  });
  return {
    answer: (link, json) => answers.set(boardKey(link), { json }),
    fail: (link, problem) => answers.set(boardKey(link), { problem }),
    reads,
    peak,
    layer: Layer.succeed(JobBoards2.JobBoards)({
      readBoard: (board, keep) =>
        board.provider === 'workday'
          ? Workday.readBoard(board, jsonOf, keep)
          : jsonOf(keyOf(board)).pipe(
              Effect.flatMap((json) => {
                const postings = Postings.postingsOf(board, json, keep);
                return postings ? Effect.succeed(postings) : Effect.fail(unreadable);
              }),
            ),
      readPosting: (board) =>
        board.provider === 'workday'
          ? Workday.readPosting(board, jsonOf)
          : jsonOf(keyOf(board)).pipe(
              Effect.flatMap((json) => {
                // A fake board holds the whole board, so one posting is the one with its ID.
                const posting =
                  board.provider === 'ashby'
                    ? Postings.onePostingOf(board, json)
                    : Postings.postingsOf(board, json)?.find(
                        (item) => item.postingId === board.postingId,
                      );
                return posting ? Effect.succeed(posting) : Effect.fail(unreadable);
              }),
            ),
    }),
  };
}

/**
 * An invented Hacker News: one "Who is hiring?" thread, or none, and its
 * top-level comments. `requests` counts the reads, as the live API's
 * requests would.
 */
export type FakeHackerNews = {
  readonly setThread: (thread: HnThread | undefined) => void;
  readonly setComments: (comments: ReadonlyArray<HnComment>) => void;
  readonly fail: (problem?: BoardUnread['problem']) => void;
  readonly requests: { count: number };
  readonly layer: Layer.Layer<HackerNews2.HackerNews>;
};

export function fakeHackerNews(): FakeHackerNews {
  let thread: HnThread | undefined;
  let comments: ReadonlyArray<HnComment> = [];
  let problem: BoardUnread['problem'] | undefined;
  const requests = { count: 0 };
  const read = <A>(value: () => A) =>
    Effect.suspend(() => {
      requests.count += 1;
      return problem
        ? Effect.fail(new BoardUnread({ problem, detail: 'The fake Hacker News fails.' }))
        : Effect.succeed(value());
    });
  return {
    setThread: (next) => {
      thread = next;
    },
    setComments: (next) => {
      comments = next;
    },
    fail: (next) => {
      problem = next;
    },
    requests,
    layer: Layer.succeed(HackerNews2.HackerNews)({
      latestThread: read(() => thread),
      comments: (_thread, after) =>
        read(() =>
          comments
            .filter((comment) => comment.createdAt > after)
            .toSorted((a, b) => a.createdAt - b.createdAt),
        ),
    }),
  };
}

/**
 * An invented X. A search answers the posts after `sinceId`, newest first,
 * at most `maxResults`, as X does. `searches` keeps each search, and
 * `billed` the posts it returned, which is what X would bill.
 */
export type FakeX = {
  readonly setPosts: (posts: ReadonlyArray<XPost>) => void;
  /** Makes each search fail with this problem, as X does with a 429 or a 5xx, or answer again. */
  readonly fail: (problem?: BoardUnread['problem']) => void;
  readonly searches: { query: string; maxResults: number; sinceId: string }[];
  readonly billed: { count: number };
  readonly layer: Layer.Layer<XPosts2.XPosts>;
};

/** Whether one post ID is newer than another: IDs grow with time, as numbers in text. */
const newer = (a: string, b: string) => a.length > b.length || (a.length === b.length && a > b);

export function fakeX(configured = true): FakeX {
  let posts: ReadonlyArray<XPost> = [];
  let problem: BoardUnread['problem'] | undefined;
  const searches: FakeX['searches'] = [];
  const billed = { count: 0 };
  return {
    setPosts: (next) => {
      posts = next;
    },
    fail: (next) => {
      problem = next;
    },
    searches,
    billed,
    layer: Layer.succeed(XPosts2.XPosts)({
      configured,
      search: (query, maxResults, sinceId) =>
        Effect.suspend(() => {
          searches.push({ query, maxResults, sinceId });
          if (problem) {
            return Effect.fail(new BoardUnread({ problem, detail: 'The fake X fails.' }));
          }
          const answer = posts
            .filter((post) => sinceId === '' || newer(post.id, sinceId))
            .toSorted((a, b) => (newer(a.id, b.id) ? -1 : 1))
            .slice(0, maxResults);
          billed.count += answer.length;
          return Effect.succeed(answer);
        }),
    }),
  };
}

/** The outside sources of a test: invented boards, Hacker News, X, catalog, and optional directory. */
export type FakeSources = {
  readonly hn: FakeHackerNews;
  readonly x: FakeX;
  readonly catalog: ReadonlyArray<CatalogBoard>;
  readonly directory?: ReadonlyArray<DirectoryBoard>;
};

/** Sources that hold nothing: no thread, no X token and an empty catalog. */
export const noSources = (): FakeSources => ({
  hn: fakeHackerNews(),
  x: fakeX(false),
  catalog: [],
});

const sourcesLayer = (sources: FakeSources) =>
  Layer.mergeAll(
    sources.hn.layer,
    sources.x.layer,
    Layer.succeed(Catalog2.Catalog)(sources.catalog),
    ...(sources.directory
      ? [Layer.succeed(DirectoryBoards2.DirectoryBoards)(sources.directory)]
      : []),
  );

/** Fake company careers pages returning HTML by URL, or failing when absent. */
export function fakeCareersPages() {
  const pages = new Map<string, string>();
  const reads = new Map<string, number>();
  return {
    pages,
    reads,
    answer: (url: string, html: string) => {
      pages.set(url, html);
    },
    layer: Layer.succeed(ApplyGuide.CareersPages)({
      readHtml: (url) => {
        reads.set(url, (reads.get(url) ?? 0) + 1);
        const html = pages.get(url);
        return html === undefined
          ? Effect.fail<CareersPageFetchError>({ problem: 'Careers page answered 404.' })
          : Effect.succeed(html);
      },
    }),
  };
}

/** Scripted Pangram human-written verification double; unconfigured by default unless a test enables it. */
export type FakePangramAnswer =
  | { readonly json: unknown }
  | { readonly problem: PangramProblem; readonly detail?: string };

export function fakePangram(configured = false) {
  const queue: FakePangramAnswer[] = [];
  const texts: string[] = [];
  const defaultHuman: PangramCheck = {
    headline: 'Fully Human Written',
    fractionHuman: 1,
    fractionAiAssisted: 0,
    fractionAi: 0,
    numAiSegments: 0,
    numAiAssistedSegments: 0,
    windows: [],
    flaggedWindows: [],
    isStrictlyHuman: true,
  };
  const evalOne = (text: string) =>
    Effect.suspend(() => {
      texts.push(text);
      const next = queue.shift();
      if (!next) {
        return Effect.succeed(defaultHuman);
      }
      if ('problem' in next) {
        return Effect.fail(
          new PangramFailed({
            problem: next.problem,
            detail: next.detail ?? 'The fake Pangram check failed.',
          }),
        );
      }
      const parsed = Pangram2.pangramCheckOf(next.json);
      return parsed
        ? Effect.succeed(parsed)
        : Effect.fail(
            new PangramFailed({
              problem: 'unreadable',
              detail: 'Fake Pangram answer did not match schema.',
            }),
          );
    });
  return {
    texts,
    answer: (...items: FakePangramAnswer[]) => {
      queue.push(...items);
    },
    layer: Layer.succeed(Pangram2.Pangram)({
      configured,
      check: evalOne,
      checkBulk: (items) =>
        Effect.gen(function* () {
          const out = new Map<string, PangramCheck>();
          for (const item of items) {
            out.set(item.id, yield* evalOne(item.text));
          }
          return out;
        }),
    }),
  };
}

/**
 * Job boards that hold nothing, each one gone, with no Hacker News thread,
 * no X token, no Pangram key and an empty catalog. The API test server uses it by default.
 */
export const JobBoardsTest = (
  boards = fakeBoards(),
  sources = noSources(),
  careers = fakeCareersPages(),
  pangram = fakePangram(false),
) => Layer.mergeAll(boards.layer, sourcesLayer(sources), careers.layer, pangram.layer);

/**
 * A fresh in-memory database with the jobs, bank and profile tables, the `SyncGroups`
 * seam that the access rule of a server change reads, the outbox, the event
 * log that a job commits through, the invented boards and sources, and a
 * model. The model is not connected unless a test passes a fake one from
 * `@repo/model`.
 */
export const JobsTest = (
  boards = fakeBoards(),
  model: Layer.Layer<Model> = Model2.ModelNotConnected,
  sources = noSources(),
  decision: Layer.Layer<DecisionModel> = Decision.DecisionModelNotConnected,
  careers = fakeCareersPages(),
  pangram = fakePangram(false),
) =>
  Layer.provideMerge(
    Layer.mergeAll(
      EventLog.eventLog([Jobs.jobsContract, Bank.bankContract, Profile.profileContract]),
      JobBoardsTest(boards, sources, careers, pangram),
      Actor.OwnerTest(),
      ...(sources.directory ? [] : [Layer.succeed(DirectoryBoards2.DirectoryBoards)([])]),
      model,
      decision,
    ),
    Layer.provideMerge(
      Layer.mergeAll(Access.SyncGroupsFromAccess, Jobs2.OutboxLive),
      Database.DatabaseTest(
        Access2.accessTables,
        Bank2.bankTables,
        Profile2.profileTables,
        ServerServer.migrateJobs,
      ),
    ),
  );
