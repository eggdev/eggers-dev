import { boardSummaryKeyOf, summarizeOpenings } from '@repo/jobs/contract/board-summaries';
import { boardUrlOf, postingKeyOf } from '@repo/jobs/contract/boards';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import { readCatalogJob, sourceLimits } from '@repo/jobs/contract/sources';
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
import { partsOf, sizeOfFit, sizeOfJob } from '@repo/jobs/jobs/pull-parts';
import {
  dedupeActiveOpenings,
  refreshBoardIndex,
  replaceBoardOpenings,
} from '@repo/jobs/repo/board-openings';
import {
  boardSummaryChange,
  boardSummaryToRow,
  nextBoardReadMillis,
  saveBoardSummary,
} from '@repo/jobs/repo/board-summaries';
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
import { defineJob, defineSchedule } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Cause, Effect } from 'effect';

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
function readBoard(
  organizationId: string,
  item: CatalogBoard,
  preferences: PreferenceLists,
  key: string,
) {
  return Effect.gen(function* () {
    const db = yield* Database;
    const boards = yield* JobBoards;
    const onBoard = new Set<string>();
    const heads: Array<PostingHead> = [];
    const suit = suitsFor(item.company, preferences);
    const at = new Date(yield* nextBoardReadMillis(db));
    const read = yield* boards
      .readBoard(item.board, (head) => {
        onBoard.add(postingKeyOf(item.board, head.postingId));
        heads.push(head);
        return suit(head);
      })
      .pipe(Effect.result);
    if (read._tag === 'Failure') {
      return null;
    }
    const url = boardUrlOf(item.board);
    const found = read.success.map((posting) =>
      foundOfPosting('catalog', item.board, item.company, posting, url),
    );
    const screening = yield* screenFound(organizationId, found, at);
    const prefix = postingKeyOf(item.board, '');
    const recordSummary = directoryBoardUrls.has(url.toLowerCase());
    const kept = found.filter((entry) => !screening.rejectedKeys.has(entry.postingKey));
    const gone = (yield* jobsWithKeyPrefix(db, organizationId, 'catalog', prefix)).filter(
      (job) => job.listed && !onBoard.has(job.postingKey),
    );
    type CatalogWrite = (tx: DrizzleDatabase) => Effect.Effect<ReadonlyArray<Change>, unknown>;
    const writes: Array<CatalogWrite> = [
      ...partsOf(
        kept,
        (entry) => sizeOfJob(entry) + sizeOfFit(screening.quickFits.get(entry.postingKey)),
      ).map(
        (part): CatalogWrite =>
          (tx) =>
            addFound(tx, organizationId, part, at, screening),
      ),
      ...partsOf(gone, sizeOfJob).map(
        (part): CatalogWrite =>
          (tx) =>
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
      ),
    ];
    if (writes.length === 0) {
      writes.push(() => Effect.succeed([]));
    }
    const commitPart = (write: CatalogWrite, index: number) =>
      Effect.gen(function* () {
        const last = index === writes.length - 1;
        let partAdded = 0;
        yield* commitAsSystem(organizationId, `${key}:${index}`, (tx) =>
          Effect.gen(function* () {
            const written = [...(yield* write(tx))];
            partAdded = countAddedJobs(written);
            if (!last) {
              return written;
            }
            yield* saveScreenedBatch(tx, screening.screenedRows);
            if (recordSummary) {
              const activeHeads = dedupeActiveOpenings(heads, at.getTime());
              const summary = summarizeOpenings(
                boardSummaryKeyOf(item.board),
                url,
                activeHeads,
                at.toISOString(),
                at.getTime(),
              );
              const savedSummary = yield* saveBoardSummary(
                tx,
                boardSummaryToRow(summary, organizationId),
              );
              if (savedSummary) {
                yield* replaceBoardOpenings(tx, {
                  organizationId,
                  board: item.board,
                  boardUrl: url,
                  companyName: item.company,
                  openings: activeHeads,
                  checkedAt: at,
                  now: at.getTime(),
                });
                written.push(boardSummaryChange(savedSummary));
                const indexChange = yield* refreshBoardIndex(tx, organizationId, at);
                if (indexChange) {
                  written.push(indexChange);
                }
              }
            }
            return written;
          }),
        );
        return partAdded;
      });
    let added = 0;
    for (const [index, write] of writes.entries()) {
      added += yield* commitPart(write, index);
    }
    return added;
  });
}

/** Runs `work` on each item: Lever's boards one at a time with a second after each, the rest 3 at once. */
function politely<A, E, R>(
  items: ReadonlyArray<CatalogBoard>,
  work: (item: CatalogBoard) => Effect.Effect<A, E, R>,
) {
  const lever = items.filter((item) => item.board.provider === 'lever');
  const others = items.filter((item) => item.board.provider !== 'lever');
  return Effect.all(
    [
      Effect.forEach(lever, (item) => Effect.tap(work(item), () => Effect.sleep('1 second')), {
        concurrency: 1,
      }),
      Effect.forEach(others, (item) => work(item), { concurrency: 3 }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.map(([a, b]) => [...a, ...b]));
}

/** Reads the next batch of the catalog for one organization, and keeps how far the day's read got. */
function readFor(organizationId: string, preferences: PreferenceLists, run: string) {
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
    const results = yield* politely(batch, (item) =>
      readBoard(organizationId, item, preferences, `jobs/catalog:${run}:${item.key}`),
    );
    const read = results.filter((count) => count !== null);
    const added = read.reduce((sum, count) => sum + count, 0);
    const last = batch.at(-1);
    const done = !last || boards.every((item) => item.key <= last.key);
    yield* commitSource(organizationId, 'catalog', `jobs/catalog:${run}:state`, (row) => ({
      ...row,
      cursor: done ? doneCursor : (last?.key ?? ''),
      cycleStartedAt: fresh ? at : row.cycleStartedAt,
      progress: (fresh ? 0 : row.progress) + batch.length,
      total: boards.length,
      lastReadAt: at,
      // A dead board is common in a catalog; only a run that read no board at all is a problem.
      problem: batch.length > 0 && read.length === 0 ? 'no-answer' : '',
    }));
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
export const readCatalog = defineJob(readCatalogJob, (_payload, { jobId }) =>
  Effect.gen(function* () {
    for (const preferences of yield* organizationsWithTitleWords(yield* Database)) {
      yield* readFor(preferences.organizationId, preferences, jobId).pipe(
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
