import { Owner } from '@repo/identity/service/owner';
import * as BoardIndex from '@repo/jobs/contract/board-index';
import type { BoardIndexProblem } from '@repo/jobs/contract/board-index';
import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as BoardSummariesModule from '@repo/jobs/repo/board-summaries';
import type { BoardIndexRow } from '@repo/jobs/repo/rows-boards';
import * as DirectoryBoardsModule from '@repo/jobs/service/directory-boards';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import * as JobBoardsModule from '@repo/jobs/service/job-boards';
import type { PostingHead } from '@repo/jobs/service/postings';
import * as Publication from '@repo/jobs/service/publication.server';
import * as DatabaseModule from '@repo/sync/service/database';
import * as Jobs from '@repo/sync/service/jobs';
import type { Job } from '@repo/sync/service/jobs';
import type { Change } from '@repo/sync/types/protocol';
import { Cause, Clock, Config, Effect, Result } from 'effect';

const dayMs = BoardIndex.directoryIndexLimits.cycleHours * 60 * 60 * 1000;
const doneCursor = '~done';
const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis)));

const nextBatchTarget: Job<{ readonly force?: boolean | null }, never> = {
  name: BoardIndex.indexDirectoryBoardsJob.name,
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

function readOneDirectoryBoard(item: DirectoryBoard) {
  return Effect.gen(function* () {
    const db = yield* DatabaseModule.Database;
    const boards = yield* JobBoardsModule.JobBoards;
    const heads: PostingHead[] = [];
    const { at, read } = yield* BoardSummariesModule.pacedBoardRead(
      db,
      item.board.provider,
      Effect.gen(function* () {
        const readAt = new Date(yield* BoardSummariesModule.nextBoardReadMillis(db));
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
    if (Result.isFailure(read)) {
      return null;
    }
    const boardUrl = Boards.boardUrlOf(item.board);
    const activeHeads = BoardOpenings.dedupeActiveOpenings(heads, at.getTime());
    const summary = BoardSummaries.summarizeOpenings(
      BoardSummaries.boardSummaryKeyOf(item.board),
      boardUrl,
      activeHeads,
      at.toISOString(),
      at.getTime(),
    );
    return { item, at, boardUrl, activeHeads, summary };
  });
}

function settleIdleRun(
  organizationId: string,
  runId: string,
  stored: BoardIndexRow,
  totalBoards: number,
  at: Date,
) {
  return Publication.commitAsSystem(organizationId, `jobs/index-dir:${runId}:settle`, (tx) =>
    Effect.gen(function* () {
      const current = yield* BoardOpenings.findBoardIndex(tx, organizationId);
      if (
        !current ||
        !current.running ||
        current.cursor !== doneCursor ||
        current.cycleStartedAt?.getTime() !== stored.cycleStartedAt?.getTime()
      ) {
        return [];
      }
      const counts = yield* BoardOpenings.boardIndexCounts(tx, organizationId, at.getTime());
      const saved = yield* BoardOpenings.saveBoardIndex(tx, {
        ...current,
        running: false,
        indexedBoards: counts.indexedBoards,
        totalBoards,
        totalOpenings: counts.totalOpenings,
        sweOpenings: counts.sweOpenings,
        updatedAt: at,
      });
      return [BoardOpenings.boardIndexChange(saved)];
    }),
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
  readonly reads: ReadonlyArray<
    NonNullable<Effect.Success<ReturnType<typeof readOneDirectoryBoard>>>
  >;
}) {
  return Publication.commitAsSystem(
    params.organizationId,
    `jobs/index-dir:${params.runId}:state`,
    (tx) =>
      Effect.gen(function* () {
        const existing = yield* BoardOpenings.findBoardIndex(tx, params.organizationId);
        if (existing && !existing.enabled) {
          return [];
        }
        const currentCursor = existing ? existing.cursor : null;
        const currentCycleMs = existing?.cycleStartedAt?.getTime() ?? null;
        if (
          currentCursor !== params.expectedCursor ||
          currentCycleMs !== params.expectedCycleStartedAtMs
        ) {
          return [];
        }
        const changes: Change[] = [];
        for (const { item, at, boardUrl, activeHeads, summary } of params.reads) {
          const saved = yield* BoardSummariesModule.saveBoardSummary(
            tx,
            BoardSummariesModule.boardSummaryToRow(summary, params.organizationId),
          );
          if (saved) {
            yield* BoardOpenings.replaceBoardOpenings(tx, {
              organizationId: params.organizationId,
              board: item.board,
              boardUrl,
              companyName: item.company,
              openings: activeHeads,
              checkedAt: at,
              now: at.getTime(),
            });
            changes.push(BoardSummariesModule.boardSummaryChange(saved));
          }
        }
        const afterAt = yield* now;
        const counts = yield* BoardOpenings.boardIndexCounts(
          tx,
          params.organizationId,
          afterAt.getTime(),
        );

        const outbox = yield* Jobs.Outbox;
        const current =
          existing ??
          BoardOpenings.blankBoardIndexRow(params.organizationId, params.totalBoards, afterAt);
        const saved = yield* BoardOpenings.saveBoardIndex(tx, {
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
              delay: `${BoardIndex.directoryIndexLimits.batchDelaySeconds} seconds`,
            },
          );
        }
        return [...changes, BoardOpenings.boardIndexChange(saved)];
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

function indexOrganization(organizationId: string, force: boolean, runId: string) {
  return Effect.gen(function* () {
    const db = yield* DatabaseModule.Database;
    const directory = yield* DirectoryBoardsModule.DirectoryBoards;
    const at = yield* now;
    const stored = yield* BoardOpenings.findBoardIndex(db, organizationId);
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
      .slice(0, BoardIndex.directoryIndexLimits.boardsPerRun);

    const outcomes = yield* politely(batch, readOneDirectoryBoard);
    const reads = outcomes.filter((read) => read !== null);
    const last = batch.at(-1);
    const done = !last || directory.every((item) => item.key <= last.key);
    const problem: BoardIndexProblem = batch.length > 0 && reads.length === 0 ? 'no-answer' : '';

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
      reads,
    });
  });
}

function targetOrganizations(organizationId: string | null) {
  return Effect.gen(function* () {
    if (organizationId !== null) {
      return [organizationId];
    }
    const db = yield* DatabaseModule.Database;
    const ids = new Set(yield* BoardOpenings.enabledBoardIndexOrganizations(db));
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
export const indexDirectoryBoards = Jobs.defineJob(
  BoardIndex.indexDirectoryBoardsJob,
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
export const indexDirectoryOften = Jobs.defineSchedule('jobs/index-directory', {
  every: `${(24 * 60) / BoardIndex.directoryIndexLimits.runsPerDay} minutes`,
  job: indexDirectoryBoards,
  payload: {},
});
