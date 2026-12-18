import { pullBoardsJob } from '@repo/jobs/contract/board-openings';
import { boardOf, boardUrlOf } from '@repo/jobs/contract/boards';
import { pullId } from '@repo/jobs/contract/jobs';
import { noPreferences } from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import { newCandidatesForPull, partsOfRead } from '@repo/jobs/jobs/pull-parts';
import type { PartWrite } from '@repo/jobs/jobs/pull-parts';
import { rateNewJobs } from '@repo/jobs/jobs/rate-job';
import {
  boardReadBudgetOf,
  currentBudgetMs,
  hasRunBudget,
  withRunBudget,
} from '@repo/jobs/jobs/screen-budget';
import type { RunBudget } from '@repo/jobs/jobs/screen-budget';
import { screenDiscovered } from '@repo/jobs/jobs/screen-discovered';
import { dedupeActiveOpenings, saveBoardSnapshot } from '@repo/jobs/repo/board-openings';
import { nextBoardReadMillis, pacedBoardReadIfBudget } from '@repo/jobs/repo/board-summaries';
import {
  companiesOf,
  companyChange,
  findCompany,
  findPreferences,
  findPull,
  pullChange,
  saveCompany,
  savePull,
  watchingOrganizations,
} from '@repo/jobs/repo/jobs';
import type { CompanyRow } from '@repo/jobs/repo/schema';
import { saveScreenedAndRefreshDigest } from '@repo/jobs/repo/triage-digest';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Outbox, defineJob, defineSchedule } from '@repo/sync/service/jobs';
import type { Job } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Cause, Clock, Effect } from 'effect';

/** How many boards one pull reads at once. A slow board never holds up the others. */
const boardsAtOnce = 4;
const pullBoardBudgetMs = 90_000;
const pullRunBudgetMs = 240_000;

const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis)));

const nextPullTarget: Job<{ readonly companyId: string }, never> = {
  name: pullBoardsJob.name,
  encode: (payload) => payload,
  execute: () => Effect.void,
};

function enqueueMorePull(
  outbox: Outbox['Service'],
  db: DrizzleDatabase,
  organizationId: string,
  companyId: string,
  run: string,
  id = `jobs/pull-more:${organizationId}:${companyId}:${run}`,
) {
  return outbox.enqueue(
    db,
    nextPullTarget,
    { companyId },
    { id, organizationId, delay: '1 minute' },
  );
}

/**
 * Commits one part of the pull of a company, keyed by the run, the company
 * and the part, so a run that repeats commits each part once. It writes
 * nothing when the owner removed the company, or changed its link, while
 * the board was read.
 */
function commitPart(company: CompanyRow, key: string, write: PartWrite) {
  return commitAsSystem(company.organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* findCompany(tx, company.organizationId, company.id);
      if (!current || current.boardUrl !== company.boardUrl) {
        return [];
      }
      return yield* write(tx, current);
    }),
  );
}

/** Keeps the time of a pull that failed, and its problem. The jobs it gave before stay. */
function saveProblem(company: CompanyRow, key: string, problem: CompanyRow['lastProblem']) {
  return commitPart(company, key, (tx, current) =>
    Effect.gen(function* () {
      const row = { ...current, lastReadAt: yield* now, lastProblem: problem };
      return [companyChange(yield* saveCompany(tx, row))];
    }),
  );
}

/** Reads the board of a company, and commits what it gave in parts, or the problem of the read. */
function readAndCommit(
  company: CompanyRow,
  run: string,
  preferences: PreferenceLists,
  runBudget: RunBudget,
) {
  return Effect.gen(function* () {
    const db = yield* Database;
    const outbox = yield* Outbox;
    const key = `jobs/pull:${run}:${company.id}`;
    const boards = yield* JobBoards;
    const board = boardOf(company.boardUrl);
    const notBoard = new BoardUnread({
      problem: 'unreadable',
      detail: 'The link is not a job board.',
    });
    if (!board) {
      if (!hasRunBudget(yield* currentBudgetMs(runBudget), runBudget)) {
        yield* enqueueMorePull(outbox, db, company.organizationId, company.id, run);
        return;
      }
      yield* Effect.logWarning(
        `The job board of ${company.name} could not be read: ${notBoard.detail}`,
      );
      yield* saveProblem(company, `${key}:0`, notBoard.problem);
      return;
    }
    const paced = yield* pacedBoardReadIfBudget(
      db,
      board.provider,
      boardReadBudgetOf(runBudget),
      Effect.gen(function* () {
        const readAt = new Date(yield* nextBoardReadMillis(db));
        const read = yield* boards.readBoard(board).pipe(Effect.result);
        return { startedAt: readAt, read };
      }),
    );
    if (paced.deferred) {
      yield* enqueueMorePull(outbox, db, company.organizationId, company.id, run);
      return;
    }
    const { startedAt, read } = paced.value;
    if (read._tag === 'Failure') {
      const problem = read.failure;
      yield* Effect.logWarning(
        `The job board of ${company.name} could not be read: ${problem.detail}`,
      );
      yield* saveProblem(company, `${key}:0`, problem.problem);
      return;
    }
    const readAt = startedAt;
    const activePostings = dedupeActiveOpenings(read.success, readAt.getTime());
    const candidates = yield* newCandidatesForPull(db, company, board, read.success, preferences);
    const screening = yield* screenDiscovered(company.organizationId, candidates, readAt, {
      maxDurationMs: pullBoardBudgetMs,
      budget: runBudget,
      onBudgetExceeded: 'defer',
    });
    const parts = yield* partsOfRead(
      db,
      company,
      board,
      read.success,
      preferences,
      key,
      readAt,
      screening,
    );
    const boardUrl = boardUrlOf(board);
    for (const part of parts.writes) {
      yield* commitPart(company, part.key, part.write);
    }
    const incomplete =
      screening.deferredKeys.size > 0 &&
      (screening.screenedRows.length > 0 ||
        !hasRunBudget(yield* currentBudgetMs(runBudget), runBudget));
    yield* commitPart(company, `${key}:done`, (tx, current) =>
      Effect.gen(function* () {
        const digestChanges = yield* saveScreenedAndRefreshDigest(
          tx,
          current.organizationId,
          screening.screenedRows,
          readAt,
        );
        const snapshot = yield* saveBoardSnapshot(tx, {
          organizationId: current.organizationId,
          board,
          boardUrl,
          companyName: current.name,
          openings: activePostings,
          at: readAt,
        });
        const next = [
          companyChange(yield* saveCompany(tx, parts.read(current))),
          ...snapshot,
          ...digestChanges,
        ];
        if (incomplete) {
          yield* enqueueMorePull(outbox, tx, current.organizationId, current.id, run);
        }
        return next;
      }),
    );
  });
}

/**
 * Reads the board of one watched company and commits what it gave, in parts
 * under the budget of one commit. A board that cannot be read changes only
 * its company: the time and the problem. A pull that fails after the read,
 * such as a commit that the database refuses, keeps a problem on its company
 * too, so the other companies go on. A run that repeats after a failure
 * commits only the parts that did not commit before, by their content keys.
 */
function pullCompany(
  organizationId: string,
  companyId: string,
  run: string,
  preferences: PreferenceLists,
  runBudget: RunBudget,
) {
  return Effect.gen(function* () {
    const db = yield* Database;
    const company = yield* findCompany(db, organizationId, companyId);
    if (!company) {
      return;
    }
    const key = `jobs/pull:${run}:${companyId}`;
    yield* readAndCommit(company, run, preferences, runBudget).pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterrupts(cause)
          ? Effect.failCause(cause)
          : Effect.gen(function* () {
              yield* Effect.logError(`The pull of ${company.name} failed`, cause);
              yield* saveProblem(company, `${key}:failed`, 'unreadable');
            }),
      ),
    );
  });
}

/** Marks the pull of an organization as running or done. */
function markPull(organizationId: string, key: string, running: boolean) {
  return commitAsSystem(organizationId, key, (db) =>
    Effect.gen(function* () {
      const at = yield* now;
      const current = yield* findPull(db, organizationId);
      const row = {
        id: pullId,
        organizationId,
        running,
        startedAt: running ? at : (current?.startedAt ?? at),
        finishedAt: running ? (current?.finishedAt ?? null) : at,
      };
      return [pullChange(yield* savePull(db, row))];
    }),
  );
}

/**
 * Asks for the fit rating of the jobs that a pull found since `since`, after
 * the pull. The rating job rates at most 25 of them and 100 in a day, and
 * none when the model is not connected or the bank is empty.
 */
function rateFound(organizationId: string, since: Date, run: string) {
  return Effect.gen(function* () {
    const outbox = yield* Outbox;
    yield* outbox.enqueue(
      yield* Database,
      rateNewJobs,
      { since: since.toISOString() },
      { id: `jobs/rate-new:${organizationId}:${run}`, organizationId },
    );
  });
}

/**
 * Pulls the boards of one organization: of one watched company, or of each
 * of them. A pull of each company marks the pull as running until each board
 * is read, and as done even when a write fails, so the screen never waits on
 * a pull that stopped. Then it asks for the rating of the jobs it found.
 */
function pullOrganization(
  organizationId: string,
  companyId: string,
  run: string,
  runBudget: RunBudget,
) {
  return Effect.gen(function* () {
    const db = yield* Database;
    if (!hasRunBudget(yield* currentBudgetMs(runBudget), runBudget)) {
      yield* enqueueMorePull(
        yield* Outbox,
        db,
        organizationId,
        companyId,
        run,
        `jobs/pull-more:${organizationId}:${companyId || 'all'}:${run}`,
      );
      return;
    }
    const since = yield* now;
    const stored = yield* findPreferences(db, organizationId);
    const preferences = stored ?? noPreferences;
    if (companyId !== '') {
      yield* pullCompany(organizationId, companyId, run, preferences, runBudget);
      return yield* rateFound(organizationId, since, run);
    }
    yield* markPull(organizationId, `jobs/pull:${run}:start`, true);
    const companies = yield* companiesOf(db, organizationId);
    yield* Effect.forEach(
      companies,
      (company) => pullCompany(organizationId, company.id, run, preferences, runBudget),
      { concurrency: boardsAtOnce, discard: true },
    ).pipe(
      Effect.ensuring(markPull(organizationId, `jobs/pull:${run}:end`, false).pipe(Effect.ignore)),
    );
    yield* rateFound(organizationId, since, run);
  });
}

/**
 * The pull of job boards. A pull asked for by the owner names its
 * organization. The hourly schedule names none, so it pulls each
 * organization that watches a company.
 */
export const pullBoards = defineJob(pullBoardsJob, ({ companyId }, { jobId, organizationId }) =>
  withRunBudget(pullRunBudgetMs, (runBudget) =>
    Effect.gen(function* () {
      const organizations =
        organizationId === null ? yield* watchingOrganizations(yield* Database) : [organizationId];
      for (const organization of organizations) {
        yield* pullOrganization(organization, companyId, jobId, runBudget);
      }
    }),
  ),
);

/**
 * The hourly pull, so a new posting reaches the owner within the hour, while
 * it is among the first. Each hour has one job ID, so a server that restarts
 * does not pull twice in an hour, and two servers pull once. A server that
 * sleeps pulls when it next wakes. Each board is still read once a pull,
 * four at once, and the ratings a pull asks for keep their caps.
 */
export const pullBoardsHourly = defineSchedule('jobs/pull-boards', {
  every: '1 hour',
  job: pullBoards,
  payload: { companyId: '' },
});
