import { boardOf, postingKeyOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { pullBoardsJob, pullId } from '@repo/jobs/contract/jobs';
import { noPreferences, suits } from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import { rateNewJobs } from '@repo/jobs/jobs/rate-job';
import {
  companiesOf,
  companyChange,
  dismissedAmong,
  findCompany,
  findPreferences,
  findPull,
  jobChange,
  jobsByPosting,
  jobsOfCompany,
  pullChange,
  saveCompany,
  saveJob,
  savePull,
  watchingOrganizations,
} from '@repo/jobs/repo/jobs';
import type { CompanyRow, JobRow } from '@repo/jobs/repo/schema';
import { JobBoards } from '@repo/jobs/service/job-boards';
import type { Posting } from '@repo/jobs/service/postings';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Outbox, defineJob, defineSchedule } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Clock, Effect } from 'effect';

/** How many boards one pull reads at once. A slow board never holds up the others. */
const boardsAtOnce = 4;

const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis)));

/** The fields of a job that a board gives, as the job keeps them. */
function boardFields(posting: Posting, company: CompanyRow) {
  return {
    title: posting.title,
    place: posting.place,
    posting: posting.posting,
    url: posting.url || company.boardUrl,
  };
}

/** Whether a pulled posting changes a stored job, so an unchanged job writes nothing. */
function changes(job: JobRow, fields: ReturnType<typeof boardFields>, companyId: string) {
  return (
    job.title !== fields.title ||
    job.place !== fields.place ||
    job.posting !== fields.posting ||
    job.url !== fields.url ||
    !job.listed ||
    job.companyId !== companyId
  );
}

/**
 * Writes what one read of a board gave, in one transaction:
 *
 * - a posting the organization holds updates its job, and is listed again;
 *   its stage stays as the owner set it, so a closed job stays closed;
 * - a new posting that suits the preferences becomes a job at Found, unless
 *   the owner deleted its job before;
 * - a job of this company whose posting left the board is no longer listed,
 *   and stays, since the owner may have applied;
 * - the company keeps the time of the read and its counts.
 */
function writeRead(
  db: DrizzleDatabase,
  company: CompanyRow,
  board: Board,
  postings: ReadonlyArray<Posting>,
  preferences: PreferenceLists,
  at: Date,
) {
  return Effect.gen(function* () {
    const { organizationId } = company;
    const keyed = postings.map((posting) => ({
      posting,
      key: postingKeyOf(board, posting.postingId),
    }));
    const keys = keyed.map((item) => item.key);
    const held = new Map(
      (yield* jobsByPosting(db, organizationId, keys)).map((job) => [job.postingKey, job]),
    );
    const dismissed = yield* dismissedAmong(db, organizationId, keys);
    const written: Array<Change> = [];
    let kept = 0;
    for (const { posting, key } of keyed) {
      const fields = boardFields(posting, company);
      const fits = suits({ ...posting, company: company.name }, preferences);
      kept += fits ? 1 : 0;
      const job = held.get(key);
      if (job) {
        // A job added from a link keeps its own company name; a pulled one follows the watched company.
        const companyId = job.source === 'pull' ? company.id : job.companyId;
        const name = job.source === 'pull' ? company.name : job.company;
        if (changes(job, fields, companyId) || name !== job.company) {
          const row = { ...job, ...fields, company: name, companyId, listed: true, updatedAt: at };
          written.push(jobChange(yield* saveJob(db, row)));
        }
      } else if (fits && !dismissed.has(key)) {
        const row: JobRow = {
          id: `pull:${key}`,
          organizationId,
          company: company.name,
          ...fields,
          source: 'pull',
          postingKey: key,
          companyId: company.id,
          stage: 'Found',
          listed: true,
          readState: 'done',
          readProblem: '',
          foundAt: at,
          updatedAt: at,
        };
        written.push(jobChange(yield* saveJob(db, row)));
      }
    }
    const onBoard = new Set(keys);
    for (const job of yield* jobsOfCompany(db, organizationId, company.id)) {
      if (job.listed && !onBoard.has(job.postingKey)) {
        written.push(jobChange(yield* saveJob(db, { ...job, listed: false, updatedAt: at })));
      }
    }
    const read = {
      ...company,
      lastReadAt: at,
      lastPostingCount: postings.length,
      lastKeptCount: kept,
      lastProblem: '',
    };
    written.push(companyChange(yield* saveCompany(db, read)));
    return written;
  });
}

/**
 * Reads the board of one watched company and commits what it gave. A board
 * that cannot be read changes only its company: the time and the problem.
 * The jobs it gave before stay. The commit is keyed by the run and the
 * company, so a run that repeats commits each company once.
 */
function pullCompany(
  organizationId: string,
  companyId: string,
  run: string,
  preferences: PreferenceLists,
) {
  return Effect.gen(function* () {
    const boards = yield* JobBoards;
    const db = yield* Database;
    const company = yield* findCompany(db, organizationId, companyId);
    if (!company) {
      return;
    }
    const board = boardOf(company.boardUrl);
    const notBoard = new BoardUnread({
      problem: 'unreadable',
      detail: 'The link is not a job board.',
    });
    const read = yield* (board ? boards.readBoard(board) : Effect.fail(notBoard)).pipe(
      Effect.result,
    );
    if (read._tag === 'Failure') {
      yield* Effect.logWarning(
        `The job board of ${company.name} could not be read: ${read.failure.detail}`,
      );
    }
    yield* commitAsSystem(organizationId, `jobs/pull:${run}:${companyId}`, (tx) =>
      Effect.gen(function* () {
        const current = yield* findCompany(tx, organizationId, companyId);
        // The owner may have removed the company, or changed its link, while the board was read.
        if (!current || current.boardUrl !== company.boardUrl) {
          return [];
        }
        const at = yield* now;
        if (read._tag === 'Failure' || !board) {
          const lastProblem = read._tag === 'Failure' ? read.failure.problem : 'unreadable';
          const row = { ...current, lastReadAt: at, lastProblem };
          return [companyChange(yield* saveCompany(tx, row))];
        }
        return yield* writeRead(tx, current, board, read.success, preferences, at);
      }),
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
 * the pull. The rating job rates at most 25 of them, and none when the model
 * is not connected or the bank is empty.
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
function pullOrganization(organizationId: string, companyId: string, run: string) {
  return Effect.gen(function* () {
    const db = yield* Database;
    const since = yield* now;
    const stored = yield* findPreferences(db, organizationId);
    const preferences = stored ?? noPreferences;
    if (companyId !== '') {
      yield* pullCompany(organizationId, companyId, run, preferences);
      return yield* rateFound(organizationId, since, run);
    }
    yield* markPull(organizationId, `jobs/pull:${run}:start`, true);
    const companies = yield* companiesOf(db, organizationId);
    yield* Effect.forEach(
      companies,
      (company) => pullCompany(organizationId, company.id, run, preferences),
      { concurrency: boardsAtOnce, discard: true },
    ).pipe(
      Effect.ensuring(markPull(organizationId, `jobs/pull:${run}:end`, false).pipe(Effect.ignore)),
    );
    yield* rateFound(organizationId, since, run);
  });
}

/**
 * The pull of job boards. A pull asked for by the owner names its
 * organization. The daily schedule names none, so it pulls each
 * organization that watches a company.
 */
export const pullBoards = defineJob(pullBoardsJob, ({ companyId }, { jobId, organizationId }) =>
  Effect.gen(function* () {
    const organizations =
      organizationId === null ? yield* watchingOrganizations(yield* Database) : [organizationId];
    for (const organization of organizations) {
      yield* pullOrganization(organization, companyId, jobId);
    }
  }),
);

/**
 * The daily pull. Each day has one job ID, so a server that restarts does
 * not pull twice in a day, and two servers pull once. The day starts at
 * midnight UTC; a server that sleeps then pulls when it next wakes.
 */
export const pullBoardsDaily = defineSchedule('jobs/pull-boards', {
  every: '1 day',
  job: pullBoards,
  payload: { companyId: '' },
});
