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
import { Cause, Clock, Effect } from 'effect';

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
 * The most bytes of the changes that one commit of a pull writes. The commit
 * is one row of the event log, and a Durable Object holds at most 2 MB in a
 * row, so a large board commits in several parts.
 */
const commitBudget = 1_000_000;

/** What a change of one job costs in the event log, besides its own fields. */
const changeOverhead = 512;

const encoder = new TextEncoder();

/** The bytes that a job with these fields takes in a change. */
function sizeOfJob(fields: {
  readonly title: string;
  readonly place: string;
  readonly posting: string;
  readonly url: string;
}) {
  return (
    encoder.encode(fields.title + fields.place + fields.posting + fields.url).length +
    changeOverhead
  );
}

/**
 * Splits `items` into parts whose sizes add up to at most `budget`, in order.
 * An item past the budget gets a part of its own.
 */
export function partsOf<T>(
  items: ReadonlyArray<T>,
  sizeOf: (item: T) => number,
  budget = commitBudget,
) {
  const parts: Array<Array<T>> = [];
  let size = 0;
  for (const item of items) {
    const itemSize = sizeOf(item);
    const last = parts.at(-1);
    if (last && size + itemSize <= budget) {
      last.push(item);
      size += itemSize;
    } else {
      parts.push([item]);
      size = itemSize;
    }
  }
  return parts;
}

type Keyed = { readonly posting: Posting; readonly key: string };

/** One part of a pull: the changes it writes in the transaction it is given. */
type PartWrite = (
  tx: DrizzleDatabase,
  current: CompanyRow,
) => Effect.Effect<ReadonlyArray<Change>, unknown>;

/** A part that writes nothing, so a read with no postings and no gone jobs still keeps its counts. */
const noPart: PartWrite = () => Effect.succeed([]);

/**
 * Writes the postings of one part of a read:
 *
 * - a posting the organization holds updates its job, and is listed again;
 *   its stage stays as the owner set it, so a closed job stays closed;
 * - a new posting that suits the preferences becomes a job at Found, unless
 *   the owner deleted its job before.
 */
function writePostings(
  db: DrizzleDatabase,
  company: CompanyRow,
  keyed: ReadonlyArray<Keyed>,
  preferences: PreferenceLists,
  at: Date,
) {
  return Effect.gen(function* () {
    const { organizationId } = company;
    const keys = keyed.map((item) => item.key);
    const held = new Map(
      (yield* jobsByPosting(db, organizationId, keys)).map((job) => [job.postingKey, job]),
    );
    const dismissed = yield* dismissedAmong(db, organizationId, keys);
    const written: Array<Change> = [];
    for (const { posting, key } of keyed) {
      const fields = boardFields(posting, company);
      const job = held.get(key);
      if (job) {
        // A job added from a link keeps its own company name; a pulled one follows the watched company.
        const companyId = job.source === 'pull' ? company.id : job.companyId;
        const name = job.source === 'pull' ? company.name : job.company;
        if (changes(job, fields, companyId) || name !== job.company) {
          const row = { ...job, ...fields, company: name, companyId, listed: true, updatedAt: at };
          written.push(jobChange(yield* saveJob(db, row)));
        }
      } else if (suits({ ...posting, company: company.name }, preferences) && !dismissed.has(key)) {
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
    return written;
  });
}

/**
 * Marks the jobs of `ids` as no longer listed, when they are still listed
 * and their posting left the board. Each job stays, since the owner may have
 * applied.
 */
function unlistGone(
  db: DrizzleDatabase,
  company: CompanyRow,
  onBoard: ReadonlySet<string>,
  ids: ReadonlySet<string>,
  at: Date,
) {
  return Effect.gen(function* () {
    const written: Array<Change> = [];
    for (const job of yield* jobsOfCompany(db, company.organizationId, company.id)) {
      if (ids.has(job.id) && job.listed && !onBoard.has(job.postingKey)) {
        written.push(jobChange(yield* saveJob(db, { ...job, listed: false, updatedAt: at })));
      }
    }
    return written;
  });
}

/**
 * The parts of what one read of a board gave, each one commit under the
 * budget: the postings, then the jobs whose posting left the board. `read`
 * gives the company with the time of the read and its counts, which the
 * last part keeps.
 */
function partsOfRead(
  db: DrizzleDatabase,
  company: CompanyRow,
  board: Board,
  postings: ReadonlyArray<Posting>,
  preferences: PreferenceLists,
  at: Date,
) {
  return Effect.gen(function* () {
    const keyed = postings.map((posting) => ({
      posting,
      key: postingKeyOf(board, posting.postingId),
    }));
    const kept = postings.filter((posting) =>
      suits({ ...posting, company: company.name }, preferences),
    ).length;
    const onBoard = new Set(keyed.map((item) => item.key));
    const gone = (yield* jobsOfCompany(db, company.organizationId, company.id)).filter(
      (job) => job.listed && !onBoard.has(job.postingKey),
    );
    const writes: Array<PartWrite> = [
      ...partsOf(keyed, (item) => sizeOfJob(boardFields(item.posting, company))).map(
        (part): PartWrite =>
          (tx, current) =>
            writePostings(tx, current, part, preferences, at),
      ),
      ...partsOf(gone, sizeOfJob).map(
        (part): PartWrite =>
          (tx, current) =>
            unlistGone(tx, current, onBoard, new Set(part.map((job) => job.id)), at),
      ),
    ];
    const read = (current: CompanyRow): CompanyRow => ({
      ...current,
      lastReadAt: at,
      lastPostingCount: postings.length,
      lastKeptCount: kept,
      lastProblem: '',
    });
    return { writes: writes.length > 0 ? writes : [noPart], read };
  });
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
function readAndCommit(company: CompanyRow, key: string, preferences: PreferenceLists) {
  return Effect.gen(function* () {
    const boards = yield* JobBoards;
    const db = yield* Database;
    const board = boardOf(company.boardUrl);
    const notBoard = new BoardUnread({
      problem: 'unreadable',
      detail: 'The link is not a job board.',
    });
    const read = yield* (board ? boards.readBoard(board) : Effect.fail(notBoard)).pipe(
      Effect.result,
    );
    if (read._tag === 'Failure' || !board) {
      const problem = read._tag === 'Failure' ? read.failure : notBoard;
      yield* Effect.logWarning(
        `The job board of ${company.name} could not be read: ${problem.detail}`,
      );
      yield* saveProblem(company, `${key}:0`, problem.problem);
      return;
    }
    const parts = yield* partsOfRead(db, company, board, read.success, preferences, yield* now);
    for (const [index, write] of parts.writes.entries()) {
      const last = index === parts.writes.length - 1;
      yield* commitPart(company, `${key}:${index}`, (tx, current) =>
        Effect.gen(function* () {
          const written = yield* write(tx, current);
          return last
            ? [...written, companyChange(yield* saveCompany(tx, parts.read(current)))]
            : written;
        }),
      );
    }
  });
}

/**
 * Reads the board of one watched company and commits what it gave, in parts
 * under the budget of one commit. A board that cannot be read changes only
 * its company: the time and the problem. A pull that fails after the read,
 * such as a commit that the database refuses, keeps a problem on its company
 * too, so the other companies go on. A run that repeats after a failure
 * commits only the parts that did not commit before, by their keys.
 */
function pullCompany(
  organizationId: string,
  companyId: string,
  run: string,
  preferences: PreferenceLists,
) {
  return Effect.gen(function* () {
    const db = yield* Database;
    const company = yield* findCompany(db, organizationId, companyId);
    if (!company) {
      return;
    }
    const key = `jobs/pull:${run}:${companyId}`;
    yield* readAndCommit(company, key, preferences).pipe(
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
