import { Owner } from '@repo/identity/service/owner';
import { directoryIndexLimits, indexDirectoryBoardsJob } from '@repo/jobs/contract/board-index';
import type { BoardIndexProblem } from '@repo/jobs/contract/board-index';
import { boardSummaryKeyOf, summarizeOpenings } from '@repo/jobs/contract/board-summaries';
import { boardUrlOf } from '@repo/jobs/contract/boards';
import {
  blankBoardIndexRow,
  boardIndexChange,
  boardIndexCounts,
  dedupeActiveOpenings,
  enabledBoardIndexOrganizations,
  findBoardIndex,
  refreshBoardIndex,
  replaceBoardOpenings,
  saveBoardIndex,
} from '@repo/jobs/repo/board-openings';
import type { BoardIndexRow } from '@repo/jobs/repo/board-openings-schema';
import {
  boardSummaryChange,
  boardSummaryToRow,
  nextBoardReadMillis,
  pacedBoardRead,
  saveBoardSummary,
} from '@repo/jobs/repo/board-summaries';
import { DirectoryBoards } from '@repo/jobs/service/directory-boards';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import { JobBoards } from '@repo/jobs/service/job-boards';
import type { PostingHead } from '@repo/jobs/service/postings';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Outbox, defineJob, defineSchedule } from '@repo/sync/service/jobs';
import type { Job } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Cause, Clock, Config, Effect } from 'effect';

const dayMs = directoryIndexLimits.cycleHours * 60 * 60 * 1000;
const doneCursor = '~done';
const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis)));

const nextBatchTarget: Job<{ readonly force?: boolean | null }, never> = {
  name: indexDirectoryBoardsJob.name,
  encode: (payload) => payload,
  execute: () => Effect.void,
};

function politely<A, E, R>(
  items: ReadonlyArray<DirectoryBoard>,
  work: (item: DirectoryBoard) => Effect.Effect<A, E, R>,
) {
  const lever = items.filter((item) => item.board.provider === 'lever');
  const others = items.filter((item) => item.board.provider !== 'lever');
  return Effect.all(
    [
      Effect.forEach(lever, (item) => work(item), { concurrency: 1 }),
      Effect.forEach(others, (item) => work(item), { concurrency: 3 }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.map(([a, b]) => [...a, ...b]));
}

function readOneDirectoryBoard(organizationId: string, item: DirectoryBoard, commitKey: string) {
  return Effect.gen(function* () {
    const db = yield* Database;
    const boards = yield* JobBoards;
    const heads: Array<PostingHead> = [];
    const { at, read } = yield* pacedBoardRead(
      db,
      item.board.provider,
      Effect.gen(function* () {
        const readAt = new Date(yield* nextBoardReadMillis(db));
        // Indexer skips full HTML body decoding by rejecting every posting in the `keep` callback.
        const outcome = yield* boards
          .readBoard(item.board, (head) => {
            heads.push(head);
            return false;
          })
          .pipe(Effect.result);
        return { at: readAt, read: outcome };
      }),
    );
    if (read._tag === 'Failure') {
      return false;
    }
    const boardUrl = boardUrlOf(item.board);
    const activeHeads = dedupeActiveOpenings(heads, at.getTime());
    const summary = summarizeOpenings(
      boardSummaryKeyOf(item.board),
      boardUrl,
      activeHeads,
      at.toISOString(),
      at.getTime(),
    );
    yield* commitAsSystem(organizationId, commitKey, (tx) =>
      Effect.gen(function* () {
        const savedSummary = yield* saveBoardSummary(
          tx,
          boardSummaryToRow(summary, organizationId),
        );
        if (!savedSummary) {
          return [];
        }
        yield* replaceBoardOpenings(tx, {
          organizationId,
          board: item.board,
          boardUrl,
          companyName: item.company,
          openings: activeHeads,
          checkedAt: at,
          now: at.getTime(),
        });
        const changes: Array<Change> = [boardSummaryChange(savedSummary)];
        const refreshedAt = new Date(Math.max(yield* Clock.currentTimeMillis, at.getTime()));
        const indexChange = yield* refreshBoardIndex(tx, organizationId, refreshedAt);
        if (indexChange) {
          changes.push(indexChange);
        }
        return changes;
      }),
    );
    return true;
  });
}

function settleIdleRun(
  organizationId: string,
  runId: string,
  stored: BoardIndexRow,
  totalBoards: number,
  at: Date,
) {
  return commitAsSystem(organizationId, `jobs/index-dir:${runId}:settle`, (tx) =>
    Effect.gen(function* () {
      const current = yield* findBoardIndex(tx, organizationId);
      if (
        !current ||
        !current.running ||
        current.cursor !== doneCursor ||
        current.cycleStartedAt?.getTime() !== stored.cycleStartedAt?.getTime()
      ) {
        return [];
      }
      const counts = yield* boardIndexCounts(tx, organizationId, at.getTime());
      const saved = yield* saveBoardIndex(tx, {
        ...current,
        running: false,
        indexedBoards: counts.indexedBoards,
        totalBoards,
        totalOpenings: counts.totalOpenings,
        sweOpenings: counts.sweOpenings,
        updatedAt: at,
      });
      return [boardIndexChange(saved)];
    }),
  );
}

function countsDiffer(
  existing: BoardIndexRow,
  counts: {
    readonly indexedBoards: number;
    readonly totalOpenings: number;
    readonly sweOpenings: number;
  },
  totalBoards: number,
) {
  return (
    existing.indexedBoards !== counts.indexedBoards ||
    existing.totalOpenings !== counts.totalOpenings ||
    existing.sweOpenings !== counts.sweOpenings ||
    existing.totalBoards !== totalBoards
  );
}

function commitBatchState(params: {
  readonly organizationId: string;
  readonly runId: string;
  readonly totalBoards: number;
  readonly expectedCursor: string | null;
  readonly expectedCycleStartedAtMs: number | null;
  readonly lastKey: string | undefined;
  readonly done: boolean;
  readonly cycleStartedAt: Date;
  readonly problem: BoardIndexProblem;
}) {
  return commitAsSystem(params.organizationId, `jobs/index-dir:${params.runId}:state`, (tx) =>
    Effect.gen(function* () {
      const existing = yield* findBoardIndex(tx, params.organizationId);
      if (existing && !existing.enabled) {
        return [];
      }
      const afterAt = yield* now;
      const counts = yield* boardIndexCounts(tx, params.organizationId, afterAt.getTime());
      const currentCursor = existing ? existing.cursor : null;
      const currentCycleMs = existing?.cycleStartedAt ? existing.cycleStartedAt.getTime() : null;
      const matchesPredecessor =
        currentCursor === params.expectedCursor &&
        currentCycleMs === params.expectedCycleStartedAtMs;

      if (!matchesPredecessor) {
        if (!existing || !countsDiffer(existing, counts, params.totalBoards)) {
          return [];
        }
        const refreshed = yield* saveBoardIndex(tx, {
          ...existing,
          indexedBoards: counts.indexedBoards,
          totalBoards: params.totalBoards,
          totalOpenings: counts.totalOpenings,
          sweOpenings: counts.sweOpenings,
          updatedAt: afterAt,
        });
        return [boardIndexChange(refreshed)];
      }

      const outbox = yield* Outbox;
      const current =
        existing ?? blankBoardIndexRow(params.organizationId, params.totalBoards, afterAt);
      const saved = yield* saveBoardIndex(tx, {
        ...current,
        running: !params.done,
        cursor: params.done ? doneCursor : (params.lastKey ?? ''),
        indexedBoards: counts.indexedBoards,
        totalBoards: params.totalBoards,
        totalOpenings: counts.totalOpenings,
        sweOpenings: counts.sweOpenings,
        lastRunAt: afterAt,
        cycleStartedAt: params.cycleStartedAt,
        cycleFinishedAt: params.done ? afterAt : null,
        problem: params.problem,
        updatedAt: afterAt,
      });
      if (!params.done && params.lastKey) {
        yield* outbox.enqueue(
          tx,
          nextBatchTarget,
          { force: false },
          {
            id: `jobs/index-directory:${params.organizationId}:${params.cycleStartedAt.getTime()}:${params.lastKey}`,
            organizationId: params.organizationId,
            delay: `${directoryIndexLimits.batchDelaySeconds} seconds`,
          },
        );
      }
      return [boardIndexChange(saved)];
    }),
  );
}

function isCycleDue(stored: BoardIndexRow | undefined, force: boolean, at: Date): boolean {
  if (!stored || stored.cycleStartedAt === null) {
    return true;
  }
  return (
    stored.cursor === doneCursor &&
    (force || at.getTime() - stored.cycleStartedAt.getTime() >= dayMs)
  );
}

function nextCycleStartMs(
  cycleDue: boolean,
  at: Date,
  expectedCycleStartedAtMs: number | null,
): number {
  if (!cycleDue) {
    return expectedCycleStartedAtMs ?? at.getTime();
  }
  return expectedCycleStartedAtMs === null
    ? at.getTime()
    : Math.max(at.getTime(), expectedCycleStartedAtMs + 1);
}

function ensureStartedIndex(
  db: DrizzleDatabase,
  organizationId: string,
  runId: string,
  totalBoards: number,
  at: Date,
) {
  return Effect.gen(function* () {
    yield* commitAsSystem(organizationId, `jobs/index-dir:${runId}:init`, (tx) =>
      Effect.gen(function* () {
        const existing = yield* findBoardIndex(tx, organizationId);
        if (existing) {
          return [];
        }
        const counts = yield* boardIndexCounts(tx, organizationId, at.getTime());
        const saved = yield* saveBoardIndex(tx, {
          ...blankBoardIndexRow(organizationId, totalBoards, at),
          running: true,
          indexedBoards: counts.indexedBoards,
          totalOpenings: counts.totalOpenings,
          sweOpenings: counts.sweOpenings,
          cycleStartedAt: at,
        });
        return [boardIndexChange(saved)];
      }),
    );
    return yield* findBoardIndex(db, organizationId);
  });
}

function indexOrganization(organizationId: string, force: boolean, runId: string) {
  return Effect.gen(function* () {
    const db = yield* Database;
    const directory = yield* DirectoryBoards;
    const at = yield* now;
    const initial = yield* findBoardIndex(db, organizationId);
    const stored =
      initial ?? (yield* ensureStartedIndex(db, organizationId, runId, directory.length, at));
    if (stored && !stored.enabled) {
      return;
    }

    const cycleDue = isCycleDue(stored, force, at);
    if (stored?.cursor === doneCursor && !cycleDue) {
      if (stored.running) {
        yield* settleIdleRun(organizationId, runId, stored, directory.length, at);
      }
      return;
    }

    const expectedCursor: string | null = stored ? stored.cursor : null;
    const expectedCycleStartedAtMs: number | null = stored?.cycleStartedAt
      ? stored.cycleStartedAt.getTime()
      : null;
    const effectiveCursor = cycleDue ? '' : (stored?.cursor ?? '');
    const cycleStartedAt = new Date(nextCycleStartMs(cycleDue, at, expectedCycleStartedAtMs));
    const batch = directory
      .filter((item) => item.key > effectiveCursor)
      .slice(0, directoryIndexLimits.boardsPerRun);

    const outcomes = yield* politely(batch, (item) =>
      readOneDirectoryBoard(organizationId, item, `jobs/index-dir:${runId}:${item.key}`),
    );
    const okCount = outcomes.filter(Boolean).length;
    const last = batch.at(-1);
    const done = !last || directory.every((item) => item.key <= last.key);
    const problem: BoardIndexProblem = batch.length > 0 && okCount === 0 ? 'no-answer' : '';

    yield* commitBatchState({
      organizationId,
      runId,
      totalBoards: directory.length,
      expectedCursor,
      expectedCycleStartedAtMs,
      lastKey: last?.key,
      done,
      cycleStartedAt,
      problem,
    });
  });
}

function targetOrganizations(organizationId: string | null) {
  return Effect.gen(function* () {
    if (organizationId !== null) {
      return [organizationId];
    }
    const db = yield* Database;
    const ids = new Set(yield* enabledBoardIndexOrganizations(db));
    const nodeEnv = yield* Config.String('NODE_ENV').pipe(Config.withDefault('development'));
    if (nodeEnv === 'production') {
      ids.add(yield* (yield* Owner).organizationOf({}));
    }
    return [...ids];
  });
}

/**
 * Indexes all supported directory ATS boards politely (40/batch) without requiring `titleWords`
 * and without writing candidate rows into `jobs_jobs`. Automatically seeds in production.
 */
export const indexDirectoryBoards = defineJob(
  indexDirectoryBoardsJob,
  ({ force }, { jobId, organizationId }) =>
    Effect.gen(function* () {
      for (const orgId of yield* targetOrganizations(organizationId)) {
        yield* indexOrganization(orgId, Boolean(force), jobId).pipe(
          Effect.catchCause((cause) =>
            Cause.hasInterrupts(cause)
              ? Effect.failCause(cause)
              : Effect.logError('Directory board indexing failed', cause),
          ),
        );
      }
    }),
);

/** Periodic fallback tick every 10 minutes to start daily refreshes or recover paused cycles. */
export const indexDirectoryOften = defineSchedule('jobs/index-directory', {
  every: `${(24 * 60) / directoryIndexLimits.runsPerDay} minutes`,
  job: indexDirectoryBoards,
  payload: {},
});
