import { postingKeyOf, postingUrlOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { jobIndexOf } from '@repo/jobs/contract/dedupe';
import { suits } from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import { reconcilePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import { partKeyOf, partsOf, sizeOfFit, sizeOfJob } from '@repo/jobs/jobs/commit-parts';
import { emptyScreening } from '@repo/jobs/jobs/screen-discovered';
import type { ScreeningOutcome, TriageCandidate } from '@repo/jobs/jobs/screen-discovered';
import { dismissedAmong } from '@repo/jobs/repo/dismissed';
import { findFit, fitChange, saveFit } from '@repo/jobs/repo/fits';
import {
  jobChange,
  jobsByPosting,
  jobsOfCompany,
  saveJob,
  unappliedJob,
} from '@repo/jobs/repo/jobs';
import type { CompanyRow, JobRow } from '@repo/jobs/repo/schema';
import { jobKeysOf } from '@repo/jobs/repo/sources';
import type { Posting } from '@repo/jobs/service/postings';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import type { Change } from '@repo/sync/types/protocol';
import { Effect } from 'effect';

/**
 * The fields of a job that a board gives, as the job keeps them: the text,
 * and the details the board gives, such as the time it went up and the pay.
 */
export function boardFields(posting: Posting, fallbackUrl: string) {
  return {
    title: posting.title,
    place: posting.place,
    posting: posting.posting,
    url: posting.url || fallbackUrl,
    postedAt: posting.postedAt === '' ? null : new Date(posting.postedAt),
    closesAt: posting.closesAt === '' ? null : new Date(posting.closesAt),
    workplace: posting.workplace,
    employment: posting.employment,
    department: posting.department,
    pay: posting.pay,
  };
}

/** Whether a pulled posting changes a stored job, so an unchanged job writes nothing. */
function changes(job: JobRow, fields: ReturnType<typeof boardFields>, companyId: string) {
  return (
    job.title !== fields.title ||
    job.place !== fields.place ||
    job.posting !== fields.posting ||
    job.url !== fields.url ||
    job.postedAt?.getTime() !== fields.postedAt?.getTime() ||
    job.closesAt?.getTime() !== fields.closesAt?.getTime() ||
    job.workplace !== fields.workplace ||
    job.employment !== fields.employment ||
    job.department !== fields.department ||
    job.pay !== fields.pay ||
    !job.listed ||
    job.companyId !== companyId
  );
}

type Keyed = { readonly posting: Posting; readonly key: string };

/** One part of a pull: the changes it writes in the transaction it is given. */
export type PartWrite = (
  tx: DrizzleDatabase,
  current: CompanyRow,
) => Effect.Effect<ReadonlyArray<Change>, unknown>;

/** One partitioned commit step with its content-addressed transaction key. */
type CommitPart = {
  readonly key: string;
  readonly write: PartWrite;
};

function updatedHeldJob(
  job: JobRow,
  company: CompanyRow,
  fields: ReturnType<typeof boardFields>,
  posting: Posting,
  at: Date,
): JobRow | null {
  const follows = job.source === 'pull' || job.source === 'catalog';
  const companyId = follows ? company.id : job.companyId;
  const name = follows ? company.name : job.company;
  const source = follows ? 'pull' : job.source;
  const promptAlerts = reconcilePromptAlerts(
    job.promptAlerts,
    {
      company: name,
      title: fields.title,
      department: fields.department,
      place: fields.place,
      posting: fields.posting,
    },
    posting.stealthAlerts ?? [],
    job.posting !== fields.posting,
  );
  const alertsChanged = JSON.stringify(job.promptAlerts) !== JSON.stringify(promptAlerts);
  if (
    !changes(job, fields, companyId) &&
    name === job.company &&
    source === job.source &&
    !alertsChanged
  ) {
    return null;
  }
  return {
    ...job,
    ...fields,
    company: name,
    companyId,
    source,
    listed: true,
    repostCount: job.listed ? job.repostCount : job.repostCount + 1,
    promptAlerts: [...promptAlerts],
    updatedAt: at,
  };
}

/**
 * Writes the postings of one part of a read:
 *
 * - a posting the organization holds updates its job, and is listed again;
 *   its stage stays as the owner set it, so a closed job stays closed; a job
 *   the board catalog found becomes a job of the watched company;
 * - a new posting that suits the preferences becomes a job at Found, unless
 *   the owner deleted its job before, or the organization holds it already
 *   by its company and title from Hacker News, X or by hand.
 */
function writePostings(
  db: DrizzleDatabase,
  company: CompanyRow,
  keyed: ReadonlyArray<Keyed>,
  preferences: PreferenceLists,
  at: Date,
  screening: ScreeningOutcome = emptyScreening,
) {
  return Effect.gen(function* () {
    const { organizationId } = company;
    const keys = keyed.map((item) => item.key);
    const held = new Map(
      (yield* jobsByPosting(db, organizationId, keys)).map((job) => [job.postingKey, job]),
    );
    const dismissed = yield* dismissedAmong(db, organizationId, keys);
    const index = jobIndexOf(yield* jobKeysOf(db, organizationId));
    const written: Array<Change> = [];
    for (const { posting, key } of keyed) {
      const fields = boardFields(posting, company.boardUrl);
      const job = held.get(key);
      if (job) {
        const nextRow = updatedHeldJob(job, company, fields, posting, at);
        if (nextRow) {
          written.push(jobChange(yield* saveJob(db, nextRow)));
        }
      } else if (
        suits({ ...posting, company: company.name }, preferences) &&
        !dismissed.has(key) &&
        !index.holds({ company: company.name, title: posting.title, postingKey: key }) &&
        !screening.rejectedKeys.has(key) &&
        !screening.deferredKeys.has(key)
      ) {
        const promptAlerts = reconcilePromptAlerts(
          [],
          {
            company: company.name,
            title: fields.title,
            department: fields.department,
            place: fields.place,
            posting: fields.posting,
          },
          posting.stealthAlerts ?? [],
        );
        const row: JobRow = {
          ...unappliedJob,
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
          promptAlerts: [...promptAlerts],
          foundAt: at,
          updatedAt: at,
        };
        written.push(jobChange(yield* saveJob(db, row)));
        const quickFit = screening.quickFits.get(key);
        if (quickFit && !(yield* findFit(db, organizationId, row.id))) {
          written.push(fitChange(yield* saveFit(db, quickFit)));
        }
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
 * Finds newly discovered board postings that pass preference filters, are not
 * already held or dismissed, and should be rapid-triaged before committing.
 */
export function newCandidatesForPull(
  db: DrizzleDatabase,
  company: CompanyRow,
  board: Board,
  postings: ReadonlyArray<Posting>,
  preferences: PreferenceLists,
) {
  return Effect.gen(function* () {
    const keyed = postings.map((posting) => ({
      posting,
      key: postingKeyOf(board, posting.postingId),
    }));
    const keys = keyed.map((item) => item.key);
    const candidates: Array<TriageCandidate> = [];
    if (keys.length === 0) {
      return candidates;
    }
    const { organizationId } = company;
    const held = new Set(
      (yield* jobsByPosting(db, organizationId, keys)).map((job) => job.postingKey),
    );
    const dismissed = yield* dismissedAmong(db, organizationId, keys);
    const index = jobIndexOf(yield* jobKeysOf(db, organizationId));
    const seenKeys = new Set<string>();
    for (const { posting, key } of keyed) {
      const candidateKey = { company: company.name, title: posting.title, postingKey: key };
      if (
        seenKeys.has(key) ||
        held.has(key) ||
        !suits({ ...posting, company: company.name }, preferences) ||
        dismissed.has(key) ||
        index.holds(candidateKey)
      ) {
        continue;
      }
      seenKeys.add(key);
      candidates.push({
        jobId: `pull:${key}`,
        postingKey: key,
        company: company.name,
        title: posting.title,
        place: posting.place,
        posting: posting.posting,
        department: posting.department,
        url: posting.url || postingUrlOf(board, posting.postingId),
        workplace: posting.workplace,
        employment: posting.employment,
        pay: posting.pay,
        ...(posting.stealthAlerts?.length ? { stealthAlerts: posting.stealthAlerts } : {}),
      });
    }
    return candidates;
  });
}

/**
 * The parts of what one read of a board gave, each one commit under the
 * budget: the postings, then the jobs whose posting left the board. `read`
 * gives the company with the time of the read and its counts, which the
 * last part keeps.
 */
export function partsOfRead(
  db: DrizzleDatabase,
  company: CompanyRow,
  board: Board,
  postings: ReadonlyArray<Posting>,
  preferences: PreferenceLists,
  commitKey: string,
  at: Date,
  screening: ScreeningOutcome = emptyScreening,
) {
  return Effect.gen(function* () {
    const keyed = postings.map((posting) => ({
      posting,
      key: postingKeyOf(board, posting.postingId),
    }));
    const heldByKey = new Map(
      (yield* jobsByPosting(
        db,
        company.organizationId,
        keyed.map((item) => item.key),
      )).map((job) => [job.postingKey, job]),
    );
    const writable = keyed.filter(
      ({ posting, key }) =>
        heldByKey.has(key) ||
        (suits({ ...posting, company: company.name }, preferences) &&
          !screening.rejectedKeys.has(key) &&
          !screening.deferredKeys.has(key)),
    );
    const kept = keyed.filter(({ posting, key }) => {
      if (!suits({ ...posting, company: company.name }, preferences)) {
        return false;
      }
      if (heldByKey.has(key)) {
        return true;
      }
      return !screening.rejectedKeys.has(key) && !screening.deferredKeys.has(key);
    }).length;
    const onBoard = new Set(keyed.map((item) => item.key));
    const gone = (yield* jobsOfCompany(db, company.organizationId, company.id)).filter(
      (job) => job.listed && !onBoard.has(job.postingKey),
    );
    const sizeOfKept = (item: { readonly posting: Posting; readonly key: string }) => {
      const existing = heldByKey.get(item.key);
      return (
        sizeOfJob({
          ...boardFields(item.posting, company.boardUrl),
          id: existing?.id ?? `pull:${item.key}`,
          company: company.name,
          companyId: company.id,
          postingKey: item.key,
          appliedVia: existing?.appliedVia ?? '',
          notes: existing?.notes ?? '',
          stageHistory: existing?.stageHistory ?? [],
          promptAlerts: existing?.promptAlerts,
          stealthAlerts: item.posting.stealthAlerts ?? [],
        }) + sizeOfFit(screening.quickFits.get(item.key))
      );
    };
    const writes: Array<CommitPart> = [
      ...partsOf(writable, sizeOfKept).map((part) => ({
        key: partKeyOf(
          commitKey,
          'add',
          part.map((item) => item.key),
        ),
        write: (tx: DrizzleDatabase, current: CompanyRow) =>
          writePostings(tx, current, part, preferences, at, screening),
      })),
      ...partsOf(gone, sizeOfJob).map((part) => ({
        key: partKeyOf(
          commitKey,
          'gone',
          part.map((job) => job.id),
        ),
        write: (tx: DrizzleDatabase, current: CompanyRow) =>
          unlistGone(tx, current, onBoard, new Set(part.map((job) => job.id)), at),
      })),
    ];
    const read = (current: CompanyRow): CompanyRow => ({
      ...current,
      lastReadAt: at,
      lastPostingCount: postings.length,
      lastKeptCount: kept,
      lastProblem: '',
    });
    return { writes, read };
  });
}
