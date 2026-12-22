import * as Boards from '@repo/jobs/contract/boards';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import * as Sources from '@repo/jobs/contract/sources';
import { catalogToggleParts } from '@repo/jobs/jobs/catalog-toggle';
import * as Discovered from '@repo/jobs/jobs/discovered';
import * as ScreenBudget from '@repo/jobs/jobs/screen-budget';
import type { RunBudget } from '@repo/jobs/jobs/screen-budget';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as BoardSummaries from '@repo/jobs/repo/board-summaries';
import * as Jobs from '@repo/jobs/repo/jobs';
import type { SourceRow } from '@repo/jobs/repo/rows-jobs';
import * as SourcesModule from '@repo/jobs/repo/sources';
import * as TriageDigest from '@repo/jobs/repo/triage-digest';
import * as CatalogModule from '@repo/jobs/service/catalog';
import type { CatalogBoard } from '@repo/jobs/service/catalog';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import * as JobBoardsModule from '@repo/jobs/service/job-boards';
import type { PostingHead } from '@repo/jobs/service/postings';
import * as Publication from '@repo/jobs/service/publication.server';
import * as DatabaseModule from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as JobsModule from '@repo/sync/service/jobs';
import type { Job } from '@repo/sync/service/jobs';
import { Cause, Clock, Effect, Result } from 'effect';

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

const nextCatalogTarget: Job<globalThis.Record<string, never>, never> = {
  name: Sources.readCatalogJob.name,
  encode: (payload) => payload,
  execute: () => Effect.void,
};

type BoardReadResult = {
  readonly key: string;
  readonly read: boolean;
  readonly added: number;
  readonly screened: number;
  readonly incomplete: boolean;
  readonly deferred: boolean;
};

let cachedDirectoryBoardUrls: ReadonlySet<string> | undefined;

function getDirectoryBoardUrls(): ReadonlySet<string> {
  cachedDirectoryBoardUrls ??= new Set(
    DirectoryBoards.getBundledDirectoryBoards().map((entry) =>
      Boards.boardUrlOf(entry.board).toLowerCase(),
    ),
  );
  return cachedDirectoryBoardUrls;
}

/** The cursor of a day's read that has read each board. */
export const doneCursor = '~done';

/** The boards that one run reads: the next ones after `cursor`, in the order of their keys. */
function nextBatch(
  boards: ReadonlyArray<CatalogBoard>,
  cursor: string,
  size: number = Sources.sourceLimits.catalogBoardsPerRun,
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
const skippedBoard = (key: string, deferred: boolean): BoardReadResult => ({
  key,
  read: false,
  added: 0,
  screened: 0,
  incomplete: deferred,
  deferred,
});

const leverGapMs = (db: SqlDatabase, batch: ReadonlyArray<CatalogBoard>, nowMs: number) =>
  BoardSummaries.leverWaitMillis(db, nowMs) > 0 &&
  batch.some((item) => item.board.provider === 'lever')
    ? 1000
    : 0;

function readBoard(
  organizationId: string,
  item: CatalogBoard,
  preferences: PreferenceLists,
  key: string,
  runBudget: RunBudget,
) {
  return Effect.gen(function* () {
    const db = yield* DatabaseModule.Database;
    const boards = yield* JobBoardsModule.JobBoards;
    const onBoard = new Set<string>();
    const heads: PostingHead[] = [];
    const suit = Discovered.suitsFor(item.company, preferences);
    const paced = yield* BoardSummaries.pacedBoardReadIfBudget(
      db,
      item.board.provider,
      ScreenBudget.boardReadBudgetOf(runBudget),
      Effect.gen(function* () {
        const readAt = new Date(yield* BoardSummaries.nextBoardReadMillis(db));
        const read = yield* boards
          .readBoard(item.board, (head) => {
            onBoard.add(Boards.postingKeyOf(item.board, head.postingId));
            heads.push(head);
            return suit(head);
          })
          .pipe(Effect.result);
        return { at: readAt, read };
      }),
    );
    if (paced.deferred) {
      return skippedBoard(item.key, true);
    }
    const { at, read } = paced.value;
    if (Result.isFailure(read)) {
      return skippedBoard(item.key, false);
    }
    const url = Boards.boardUrlOf(item.board);
    const found = read.success.map((posting) =>
      Discovered.foundOfPosting('catalog', item.board, item.company, posting, url),
    );
    const screening = yield* Discovered.screenFound(organizationId, found, at, {
      maxDurationMs: catalogBoardBudgetMs,
      budget: runBudget,
      onBudgetExceeded: 'defer',
    });
    const prefix = Boards.postingKeyOf(item.board, '');
    const recordSummary = getDirectoryBoardUrls().has(url.toLowerCase());
    const kept = found.filter(
      (entry) =>
        !screening.rejectedKeys.has(entry.postingKey) &&
        !screening.deferredKeys.has(entry.postingKey),
    );
    const added = yield* catalogToggleParts({
      db,
      organizationId,
      prefix,
      key,
      kept,
      onBoard,
      screening,
      at,
    });
    if (screening.screenedRows.length > 0 || recordSummary) {
      yield* Publication.commitAsSystem(organizationId, `${key}:done`, (tx) =>
        Effect.gen(function* () {
          const digestChanges = yield* TriageDigest.saveScreenedAndRefreshDigest(
            tx,
            organizationId,
            screening.screenedRows,
            at,
          );
          if (!recordSummary) {
            return digestChanges;
          }
          const summary = yield* BoardOpenings.saveBoardSnapshot(tx, {
            organizationId,
            board: item.board,
            boardUrl: url,
            companyName: item.company,
            openings: BoardOpenings.dedupeActiveOpenings(heads, at.getTime()),
            at,
          });
          return [...digestChanges, ...summary];
        }),
      );
    }
    return {
      key: item.key,
      read: true,
      added,
      screened: screening.screenedRows.length,
      incomplete: screening.deferredKeys.size > 0,
      deferred: false,
    } satisfies BoardReadResult;
  });
}

/** Runs `work` on each item: Lever's boards one at a time via the shared cadence, the rest 3 at once. */
function politely<E, R>(
  items: ReadonlyArray<CatalogBoard>,
  work: (item: CatalogBoard) => Effect.Effect<BoardReadResult, E, R>,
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

function enqueueMoreCatalog(db: SqlDatabase, organizationId: string, run: string) {
  return JobsModule.Outbox.pipe(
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
) {
  return Effect.gen(function* () {
    const db = yield* DatabaseModule.Database;
    const source = yield* Discovered.sourceOf(organizationId, 'catalog');
    if (!source.enabled) {
      return;
    }
    const at = yield* Discovered.now;
    const fresh = startsDay(source, at);
    if (source.cursor === doneCursor && !fresh) {
      return;
    }
    const watched = new Set(
      (yield* Jobs.companiesOf(db, organizationId)).map((company) =>
        company.boardUrl.toLowerCase(),
      ),
    );
    const boards = (yield* CatalogModule.Catalog).filter(
      (item) => !watched.has(Boards.boardUrlOf(item.board).toLowerCase()),
    );
    const cursor = fresh ? '' : source.cursor;
    const batch = nextBatch(boards, cursor);
    if (
      batch.length > 0 &&
      !ScreenBudget.hasRunBudget(yield* ScreenBudget.currentBudgetMs(runBudget), runBudget)
    ) {
      yield* enqueueMoreCatalog(db, organizationId, run);
      return;
    }
    const readJobKey = `jobs/catalog:${run}`;
    const results = yield* politely(batch, (item) =>
      readBoard(organizationId, item, preferences, `${readJobKey}:${item.key}`, runBudget),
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
    const afterMs = yield* ScreenBudget.currentBudgetMs(runBudget);
    const afterWallMs = yield* Clock.currentTimeMillis;
    const shouldContinue =
      firstIncomplete !== -1 &&
      (results.some((result) => result.screened > 0 || result.added > 0 || result.deferred) ||
        firstIncomplete > 0 ||
        !ScreenBudget.hasRunBudget(afterMs, runBudget, leverGapMs(db, batch, afterWallMs)));
    yield* Discovered.commitSource(
      organizationId,
      'catalog',
      `jobs/catalog:${run}:state`,
      (row) => ({
        ...row,
        cursor: nextCursor,
        cycleStartedAt: fresh ? at : row.cycleStartedAt,
        progress: (fresh ? 0 : row.progress) + completedPrefix,
        total: boards.length,
        lastReadAt: at,
        // A dead board is common in a catalog; only a run that read no attempted board is a problem.
        problem: attemptedCount > 0 && readCount === 0 ? 'no-answer' : '',
      }),
    );
    if (shouldContinue) {
      yield* enqueueMoreCatalog(db, organizationId, run);
    }
    if (added > 0) {
      yield* Discovered.rateFound(organizationId, at, `catalog:${run}`);
    }
  });
}

/**
 * One run of the catalog: the next batch for each organization whose
 * preferences hold a title word. A failure of one organization is logged,
 * and the next run goes on from the last commit.
 */
export const readCatalog = JobsModule.defineJob(
  Sources.readCatalogJob,
  (_payload, { jobId, organizationId }) =>
    ScreenBudget.withRunBudget(catalogRunBudgetMs, (runBudget) =>
      Effect.gen(function* () {
        const allOrgs = yield* SourcesModule.organizationsWithTitleWords(
          yield* DatabaseModule.Database,
        );
        const targets =
          organizationId === null
            ? allOrgs
            : allOrgs.filter((preferences) => preferences.organizationId === organizationId);
        for (const preferences of targets) {
          yield* readFor(preferences.organizationId, preferences, jobId, runBudget).pipe(
            Effect.catchCause((cause) =>
              Cause.hasInterrupts(cause)
                ? Effect.failCause(cause)
                : Effect.logError('A read of the board catalog failed', cause),
            ),
          );
        }
      }),
    ),
);

/** The read of the catalog, each 10 minutes: 144 runs of 50 boards a day. */
export const readCatalogOften = JobsModule.defineSchedule('jobs/read-catalog', {
  every: `${(24 * 60) / Sources.sourceLimits.catalogRunsPerDay} minutes`,
  job: readCatalog,
  payload: {},
});
