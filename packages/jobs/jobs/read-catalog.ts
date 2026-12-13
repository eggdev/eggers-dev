import { boardUrlOf, postingKeyOf } from '@repo/jobs/contract/boards';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import { readCatalogJob, sourceLimits } from '@repo/jobs/contract/sources';
import { partKeyOf, partsOf, sizeOfFit, sizeOfJob } from '@repo/jobs/jobs/commit-parts';
import {
  addFound,
  commitSource,
  countAddedJobs,
  foundOfPosting,
  now,
  rateFound,
  screenFound,
  sourceOf,
  suitsFor,
} from '@repo/jobs/jobs/discovered';
import { createRunBudget, hasRunBudget } from '@repo/jobs/jobs/screen-budget';
import type { RunBudget } from '@repo/jobs/jobs/screen-budget';
import { dedupeActiveOpenings, saveBoardSnapshot } from '@repo/jobs/repo/board-openings';
import { nextBoardReadMillis } from '@repo/jobs/repo/board-summaries';
import { companiesOf as watchedCompaniesOf, jobChange, saveJob } from '@repo/jobs/repo/jobs';
import type { SourceRow } from '@repo/jobs/repo/schema';
import { saveScreenedBatch } from '@repo/jobs/repo/screened';
import { jobsWithKeyPrefix, organizationsWithTitleWords } from '@repo/jobs/repo/sources';
import { Catalog } from '@repo/jobs/service/catalog';
import type { CatalogBoard } from '@repo/jobs/service/catalog';
import { bundledDirectoryBoards } from '@repo/jobs/service/directory-boards';
import { JobBoards } from '@repo/jobs/service/job-boards';
import type { PostingHead } from '@repo/jobs/service/postings';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Outbox, defineJob, defineSchedule } from '@repo/sync/service/jobs';
import type { Job } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Cause, Clock, Effect } from 'effect';

/**
 * The read of the board catalog. Each 10 minutes one run reads the next 50
 * boards, so the whole catalog is read once a day across 144 alarm runs,
 * and no run passes the subrequests of one alarm. The day's read starts 24
 * hours after the last one started, and goes on from the key of the last
 * board it read, so a run that stops loses nothing. A board the owner
 * watches is left out: the hourly pull reads it.
 *
 * It keeps the politeness of the hourly pull: one request a board, a time
 * limit, a size limit, and at most 4 boards at once. Lever's robots.txt asks
 * for a second between requests, so its boards go one at a time, with a
 * second after each, beside the other boards 3 at once.
 */

const day = 24 * 60 * 60 * 1000;
const catalogBoardBudgetMs = 90_000;
const catalogRunBudgetMs = 150_000;

const nextCatalogTarget: Job<Record<string, never>, never> = {
  name: readCatalogJob.name,
  encode: (payload) => payload,
  execute: () => Effect.void,
};

type BoardReadResult = {
  readonly key: string;
  readonly read: boolean;
  readonly added: number;
  readonly screened: number;
  readonly incomplete: boolean;
};

type LeverPace = { attempted: boolean };

type CatalogPart = {
  readonly key: string;
  readonly write: (tx: DrizzleDatabase) => Effect.Effect<ReadonlyArray<Change>, unknown>;
};

const directoryBoardUrls = new Set(
  bundledDirectoryBoards.map((entry) => boardUrlOf(entry.board).toLowerCase()),
);

/** The cursor of a day's read that has read each board. */
export const doneCursor = '~done';

/** The boards that one run reads: the next ones after `cursor`, in the order of their keys. */
function nextBatch(
  boards: ReadonlyArray<CatalogBoard>,
  cursor: string,
  size: number = sourceLimits.catalogBoardsPerRun,
): ReadonlyArray<CatalogBoard> {
  return boards.filter((item) => item.key > cursor).slice(0, size);
}

/** Whether a new day's read starts now: none started yet, or the last one is done and a day old. */
function startsDay(source: SourceRow, at: Date): boolean {
  if (source.cycleStartedAt === null) {
    return true;
  }
  return source.cursor === doneCursor && at.getTime() - source.cycleStartedAt.getTime() >= day;
}

/**
 * Reads one board of the catalog and commits what it gave: the postings
 * that suit the preferences and the organization does not hold, as jobs of
 * the catalog, and the catalog jobs of the board whose posting left it, as
 * no longer listed. It answers how many jobs it added, or null when the
 * board could not be read.
 */
const skippedBoard = (key: string, incomplete: boolean): BoardReadResult => ({
  key,
  read: false,
  added: 0,
  screened: 0,
  incomplete,
});

const leverGapMs = (batch: ReadonlyArray<CatalogBoard>, leverPace: LeverPace) =>
  leverPace.attempted && batch.some((item) => item.board.provider === 'lever') ? 1000 : 0;

function readBoard(
  organizationId: string,
  item: CatalogBoard,
  preferences: PreferenceLists,
  key: string,
  runBudget: RunBudget,
  leverPace: LeverPace,
) {
  return Effect.gen(function* () {
    if (!hasRunBudget(yield* Clock.currentTimeMillis, runBudget)) {
      return skippedBoard(item.key, true);
    }
    const db = yield* Database;
    const boards = yield* JobBoards;
    const onBoard = new Set<string>();
    const heads: Array<PostingHead> = [];
    const suit = suitsFor(item.company, preferences);
    const at = new Date(yield* nextBoardReadMillis(db));
    if (item.board.provider === 'lever') {
      leverPace.attempted = true;
    }
    const read = yield* boards
      .readBoard(item.board, (head) => {
        onBoard.add(postingKeyOf(item.board, head.postingId));
        heads.push(head);
        return suit(head);
      })
      .pipe(Effect.result);
    if (read._tag === 'Failure') {
      return skippedBoard(item.key, false);
    }
    const url = boardUrlOf(item.board);
    const found = read.success.map((posting) =>
      foundOfPosting('catalog', item.board, item.company, posting, url),
    );
    const screening = yield* screenFound(organizationId, found, at, {
      maxDurationMs: catalogBoardBudgetMs,
      budget: runBudget,
      onBudgetExceeded: 'defer',
    });
    const prefix = postingKeyOf(item.board, '');
    const recordSummary = directoryBoardUrls.has(url.toLowerCase());
    const kept = found.filter(
      (entry) =>
        !screening.rejectedKeys.has(entry.postingKey) &&
        !screening.deferredKeys.has(entry.postingKey),
    );
    const gone = (yield* jobsWithKeyPrefix(db, organizationId, 'catalog', prefix)).filter(
      (job) => job.listed && !onBoard.has(job.postingKey),
    );
    const writes: Array<CatalogPart> = [
      ...partsOf(
        kept,
        (entry) => sizeOfJob(entry) + sizeOfFit(screening.quickFits.get(entry.postingKey)),
      ).map((part) => ({
        key: partKeyOf(
          key,
          'add',
          part.map((entry) => entry.postingKey),
        ),
        write: (tx: DrizzleDatabase) => addFound(tx, organizationId, part, at, screening),
      })),
      ...partsOf(gone, sizeOfJob).map((part) => ({
        key: partKeyOf(
          key,
          'gone',
          part.map((job) => job.id),
        ),
        write: (tx: DrizzleDatabase) =>
          Effect.gen(function* () {
            const ids = new Set(part.map((job) => job.id));
            const changes: Array<Change> = [];
            for (const job of yield* jobsWithKeyPrefix(tx, organizationId, 'catalog', prefix)) {
              if (ids.has(job.id) && job.listed && !onBoard.has(job.postingKey)) {
                changes.push(
                  jobChange(yield* saveJob(tx, { ...job, listed: false, updatedAt: at })),
                );
              }
            }
            return changes;
          }),
      })),
    ];
    let added = 0;
    for (const part of writes) {
      let partAdded = 0;
      yield* commitAsSystem(organizationId, part.key, (tx) =>
        Effect.gen(function* () {
          const written = yield* part.write(tx);
          partAdded = countAddedJobs(written);
          return written;
        }),
      );
      added += partAdded;
    }
    if (screening.screenedRows.length > 0 || recordSummary) {
      yield* commitAsSystem(organizationId, `${key}:done`, (tx) =>
        Effect.gen(function* () {
          yield* saveScreenedBatch(tx, screening.screenedRows);
          if (!recordSummary) {
            return [];
          }
          return yield* saveBoardSnapshot(tx, {
            organizationId,
            board: item.board,
            boardUrl: url,
            companyName: item.company,
            openings: dedupeActiveOpenings(heads, at.getTime()),
            at,
          });
        }),
      );
    }
    return {
      key: item.key,
      read: true,
      added,
      screened: screening.screenedRows.length,
      incomplete: screening.deferredKeys.size > 0,
    } satisfies BoardReadResult;
  });
}

/** Runs `work` on each item: Lever's boards one at a time with a second before each next request, the rest 3 at once. */
function politely<E, R>(
  items: ReadonlyArray<CatalogBoard>,
  runBudget: RunBudget,
  leverPace: LeverPace,
  work: (item: CatalogBoard) => Effect.Effect<BoardReadResult, E, R>,
) {
  const lever = items.filter((item) => item.board.provider === 'lever');
  const others = items.filter((item) => item.board.provider !== 'lever');
  return Effect.all(
    [
      Effect.forEach(
        lever,
        (item) =>
          Effect.gen(function* () {
            if (leverPace.attempted) {
              if (!hasRunBudget(yield* Clock.currentTimeMillis, runBudget, 1000)) {
                return skippedBoard(item.key, true);
              }
              yield* Effect.sleep('1 second');
            }
            return yield* work(item);
          }),
        { concurrency: 1 },
      ),
      Effect.forEach(others, (item) => work(item), { concurrency: 3 }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.map(([a, b]) => [...a, ...b]));
}

function enqueueMoreCatalog(db: DrizzleDatabase, organizationId: string, run: string) {
  return Outbox.pipe(
    Effect.flatMap((outbox) =>
      outbox.enqueue(
        db,
        nextCatalogTarget,
        {},
        { id: `jobs/catalog-more:${organizationId}:${run}`, organizationId, delay: '1 minute' },
      ),
    ),
  );
}

/** Reads the next batch of the catalog for one organization, and keeps how far the day's read got. */
function readFor(
  organizationId: string,
  preferences: PreferenceLists,
  run: string,
  runBudget: RunBudget,
  leverPace: LeverPace,
) {
  return Effect.gen(function* () {
    const source = yield* sourceOf(organizationId, 'catalog');
    if (!source.enabled) {
      return;
    }
    const at = yield* now;
    const fresh = startsDay(source, at);
    if (source.cursor === doneCursor && !fresh) {
      return;
    }
    const watched = new Set(
      (yield* watchedCompaniesOf(yield* Database, organizationId)).map((company) =>
        company.boardUrl.toLowerCase(),
      ),
    );
    const boards = (yield* Catalog).filter(
      (item) => !watched.has(boardUrlOf(item.board).toLowerCase()),
    );
    const cursor = fresh ? '' : source.cursor;
    const batch = nextBatch(boards, cursor);
    if (batch.length > 0 && !hasRunBudget(yield* Clock.currentTimeMillis, runBudget)) {
      yield* enqueueMoreCatalog(yield* Database, organizationId, run);
      return;
    }
    const readJobKey = `jobs/catalog:${run}`;
    const results = yield* politely(batch, runBudget, leverPace, (item) =>
      readBoard(
        organizationId,
        item,
        preferences,
        `${readJobKey}:${item.key}`,
        runBudget,
        leverPace,
      ),
    );
    const byKey = new Map(results.map((result) => [result.key, result]));
    const readCount = results.filter((result) => result.read).length;
    const attemptedCount = results.filter((result) => result.read || !result.incomplete).length;
    const added = results.reduce((sum, result) => sum + result.added, 0);
    const firstIncomplete = batch.findIndex((item) => byKey.get(item.key)?.incomplete === true);
    const completedPrefix = firstIncomplete === -1 ? batch.length : firstIncomplete;
    const lastCompleted = completedPrefix > 0 ? batch[completedPrefix - 1] : undefined;
    let nextCursor = cursor;
    if (firstIncomplete === -1) {
      nextCursor =
        !lastCompleted || boards.every((item) => item.key <= lastCompleted.key)
          ? doneCursor
          : lastCompleted.key;
    } else {
      nextCursor = lastCompleted?.key ?? cursor;
    }
    const shouldContinue =
      firstIncomplete !== -1 &&
      (results.some((result) => result.screened > 0 || result.added > 0) ||
        firstIncomplete > 0 ||
        !hasRunBudget(yield* Clock.currentTimeMillis, runBudget, leverGapMs(batch, leverPace)));
    yield* commitSource(organizationId, 'catalog', `jobs/catalog:${run}:state`, (row) => ({
      ...row,
      cursor: nextCursor,
      cycleStartedAt: fresh ? at : row.cycleStartedAt,
      progress: (fresh ? 0 : row.progress) + completedPrefix,
      total: boards.length,
      lastReadAt: at,
      // A dead board is common in a catalog; only a run that read no attempted board is a problem.
      problem: attemptedCount > 0 && readCount === 0 ? 'no-answer' : '',
    }));
    if (shouldContinue) {
      yield* enqueueMoreCatalog(yield* Database, organizationId, run);
    }
    if (added > 0) {
      yield* rateFound(organizationId, at, `catalog:${run}`);
    }
  });
}

/**
 * One run of the catalog: the next batch for each organization whose
 * preferences hold a title word. A failure of one organization is logged,
 * and the next run goes on from the last commit.
 */
export const readCatalog = defineJob(readCatalogJob, (_payload, { jobId, organizationId }) =>
  Effect.gen(function* () {
    const runBudget = createRunBudget(yield* Clock.currentTimeMillis, catalogRunBudgetMs);
    const leverPace: LeverPace = { attempted: false };
    const allOrgs = yield* organizationsWithTitleWords(yield* Database);
    const targets =
      organizationId === null
        ? allOrgs
        : allOrgs.filter((preferences) => preferences.organizationId === organizationId);
    for (const preferences of targets) {
      yield* readFor(preferences.organizationId, preferences, jobId, runBudget, leverPace).pipe(
        Effect.catchCause((cause) =>
          Cause.hasInterrupts(cause)
            ? Effect.failCause(cause)
            : Effect.logError('A read of the board catalog failed', cause),
        ),
      );
    }
  }),
);

/** The read of the catalog, each 10 minutes: 144 runs of 50 boards a day. */
export const readCatalogOften = defineSchedule('jobs/read-catalog', {
  every: `${(24 * 60) / sourceLimits.catalogRunsPerDay} minutes`,
  job: readCatalog,
  payload: {},
});
