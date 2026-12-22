import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as Boards from '@repo/jobs/contract/boards';
import * as Preferences from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import * as PullParts from '@repo/jobs/jobs/pull-parts';
import type { PartWrite } from '@repo/jobs/jobs/pull-parts';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import * as ScreenBudget from '@repo/jobs/jobs/screen-budget';
import type { RunBudget } from '@repo/jobs/jobs/screen-budget';
import * as ScreenDiscovered from '@repo/jobs/jobs/screen-discovered';
import * as BoardOpeningsModule from '@repo/jobs/repo/board-openings';
import * as BoardSummaries from '@repo/jobs/repo/board-summaries';
import * as Jobs from '@repo/jobs/repo/jobs';
import type { CompanyRow } from '@repo/jobs/repo/rows-jobs';
import * as TriageDigest from '@repo/jobs/repo/triage-digest';
import * as JobBoardsModule from '@repo/jobs/service/job-boards';
import * as Publication from '@repo/jobs/service/publication.server';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import * as DatabaseModule from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as JobsModule from '@repo/sync/service/jobs';
import type { Job } from '@repo/sync/service/jobs';
import { Cause, Clock, Effect, Result } from 'effect';

/** How many boards one pull reads at once. A slow board never holds up the others. */
const boardsAtOnce = 4;
const pullBoardBudgetMs = 90_000;
const pullRunBudgetMs = 240_000;

const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis)));

const nextPullTarget: Job<{ readonly companyId: string }, never> = {
  name: BoardOpenings.pullBoardsJob.name,
  encode: (payload) => payload,
  execute: () => Effect.void,
};

function enqueueMorePull(
  outbox: JobsModule.Outbox['Service'],
  db: SqlDatabase,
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
  return Publication.commitAsSystem(company.organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* Jobs.findCompany(tx, company.organizationId, company.id);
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
      return [Jobs.companyChange(yield* Jobs.saveCompany(tx, row))];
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
    const db = yield* DatabaseModule.Database;
    const outbox = yield* JobsModule.Outbox;
    const key = `jobs/pull:${run}:${company.id}`;
    const boards = yield* JobBoardsModule.JobBoards;
    const board = Boards.boardOf(company.boardUrl);
    const notBoard = new BoardUnread({
      problem: 'unreadable',
      detail: 'The link is not a job board.',
    });
    if (!board) {
      if (!ScreenBudget.hasRunBudget(yield* ScreenBudget.currentBudgetMs(runBudget), runBudget)) {
        yield* enqueueMorePull(outbox, db, company.organizationId, company.id, run);
        return;
      }
      yield* Effect.logWarning(
        `The job board of ${company.name} could not be read: ${notBoard.detail}`,
      );
      yield* saveProblem(company, `${key}:0`, notBoard.problem);
      return;
    }
    const paced = yield* BoardSummaries.pacedBoardReadIfBudget(
      db,
      board.provider,
      ScreenBudget.boardReadBudgetOf(runBudget),
      Effect.gen(function* () {
        const readAt = new Date(yield* BoardSummaries.nextBoardReadMillis(db));
        const read = yield* boards.readBoard(board).pipe(Effect.result);
        return { startedAt: readAt, read };
      }),
    );
    if (paced.deferred) {
      yield* enqueueMorePull(outbox, db, company.organizationId, company.id, run);
      return;
    }
    const { startedAt, read } = paced.value;
    if (Result.isFailure(read)) {
      const problem = read.failure;
      yield* Effect.logWarning(
        `The job board of ${company.name} could not be read: ${problem.detail}`,
      );
      yield* saveProblem(company, `${key}:0`, problem.problem);
      return;
    }
    const readAt = startedAt;
    const activePostings = BoardOpeningsModule.dedupeActiveOpenings(read.success, readAt.getTime());
    const candidates = yield* PullParts.newCandidatesForPull(
      db,
      company,
      board,
      read.success,
      preferences,
    );
    const screening = yield* ScreenDiscovered.screenDiscovered(
      company.organizationId,
      candidates,
      readAt,
      {
        maxDurationMs: pullBoardBudgetMs,
        budget: runBudget,
        onBudgetExceeded: 'defer',
      },
    );
    const parts = yield* PullParts.partsOfRead(
      db,
      company,
      board,
      read.success,
      preferences,
      key,
      readAt,
      screening,
    );
    const boardUrl = Boards.boardUrlOf(board);
    for (const part of parts.writes) {
      yield* commitPart(company, part.key, part.write);
    }
    const incomplete =
      screening.deferredKeys.size > 0 &&
      (screening.screenedRows.length > 0 ||
        !ScreenBudget.hasRunBudget(yield* ScreenBudget.currentBudgetMs(runBudget), runBudget));
    yield* commitPart(company, `${key}:done`, (tx, current) =>
      Effect.gen(function* () {
        const digestChanges = yield* TriageDigest.saveScreenedAndRefreshDigest(
          tx,
          current.organizationId,
          screening.screenedRows,
          readAt,
        );
        const snapshot = yield* BoardOpeningsModule.saveBoardSnapshot(tx, {
          organizationId: current.organizationId,
          board,
          boardUrl,
          companyName: current.name,
          openings: activePostings,
          at: readAt,
        });
        const next = [
          Jobs.companyChange(yield* Jobs.saveCompany(tx, parts.read(current))),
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
    const db = yield* DatabaseModule.Database;
    const company = yield* Jobs.findCompany(db, organizationId, companyId);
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
  return Publication.commitAsSystem(organizationId, key, (db) =>
    Effect.gen(function* () {
      const at = yield* now;
      const current = yield* Jobs.findPull(db, organizationId);
      const row = {
        id: BoardOpenings.pullId,
        organizationId,
        running,
        startedAt: running ? at : (current?.startedAt ?? at),
        finishedAt: running ? (current?.finishedAt ?? null) : at,
      };
      return [Jobs.pullChange(yield* Jobs.savePull(db, row))];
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
    const outbox = yield* JobsModule.Outbox;
    yield* outbox.enqueue(
      yield* DatabaseModule.Database,
      RateJob.rateNewJobs,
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
    const db = yield* DatabaseModule.Database;
    if (!ScreenBudget.hasRunBudget(yield* ScreenBudget.currentBudgetMs(runBudget), runBudget)) {
      yield* enqueueMorePull(
        yield* JobsModule.Outbox,
        db,
        organizationId,
        companyId,
        run,
        `jobs/pull-more:${organizationId}:${companyId || 'all'}:${run}`,
      );
      return;
    }
    const since = yield* now;
    const stored = yield* Jobs.findPreferences(db, organizationId);
    const preferences = stored ?? Preferences.noPreferences;
    if (companyId !== '') {
      yield* pullCompany(organizationId, companyId, run, preferences, runBudget);
      return yield* rateFound(organizationId, since, run);
    }
    yield* markPull(organizationId, `jobs/pull:${run}:start`, true);
    const companies = yield* Jobs.companiesOf(db, organizationId);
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
export const pullBoards = JobsModule.defineJob(
  BoardOpenings.pullBoardsJob,
  ({ companyId }, { jobId, organizationId }) =>
    ScreenBudget.withRunBudget(pullRunBudgetMs, (runBudget) =>
      Effect.gen(function* () {
        const organizations =
          organizationId === null
            ? yield* Jobs.watchingOrganizations(yield* DatabaseModule.Database)
            : [organizationId];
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
export const pullBoardsHourly = JobsModule.defineSchedule('jobs/pull-boards', {
  every: '1 hour',
  job: pullBoards,
  payload: { companyId: '' },
});
