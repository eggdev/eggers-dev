import { postingKeyOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { jobIndexOf } from '@repo/jobs/contract/dedupe';
import { suits } from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import { reconcilePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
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
import type { CompanyRow, FitRow, JobRow } from '@repo/jobs/repo/schema';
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

/**
 * The most bytes of the changes that one commit of a pull writes. The commit
 * is one row of the event log, and a Durable Object holds at most 2 MB in a
 * row, so a large board commits in several parts.
 */
const commitBudget = 1_000_000;

/** What a change of one job or quick fit costs in the event log, besides its own fields. */
const jobChangeOverhead = 1024;
const fitChangeOverhead = 1024;

const encoder = new TextEncoder();

const jsonBytes = (value: unknown) => encoder.encode(JSON.stringify(value)).length;

/** The bytes that a job with these fields takes in a change. */
export function sizeOfJob(fields: {
  readonly company?: string;
  readonly title: string;
  readonly place: string;
  readonly posting: string;
  readonly url: string;
  readonly employment?: string;
  readonly department?: string;
  readonly pay?: string;
  readonly promptAlerts?: ReadonlyArray<PromptAlert>;
  readonly stealthAlerts?: ReadonlyArray<PromptAlert>;
}) {
  const payload = [
    fields.company ?? '',
    fields.title,
    fields.place,
    fields.posting,
    fields.url,
    fields.employment ?? '',
    fields.department ?? '',
    fields.pay ?? '',
    fields.promptAlerts ?? fields.stealthAlerts ?? [],
  ];
  return jsonBytes(payload) + jobChangeOverhead;
}

/** The bytes that a paired quick-fit change adds to the sync event log. */
export const sizeOfFit = (fit: FitRow | undefined): number =>
  fit ? jsonBytes([fit.summary, fit.gaps, fit.technologies, fit.gapTypes]) + fitChangeOverhead : 0;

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
export type PartWrite = (
  tx: DrizzleDatabase,
  current: CompanyRow,
) => Effect.Effect<ReadonlyArray<Change>, unknown>;

/** A part that writes nothing, so a read with no postings and no gone jobs still keeps its counts. */
const noPart: PartWrite = () => Effect.succeed([]);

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
        // A job added from a link keeps its own company name; a pulled one follows the watched
        // company, and so does a catalog job once its company is watched.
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
            posting: fields.posting,
          },
          posting.stealthAlerts ?? [],
          job.posting !== fields.posting,
        );
        const alertsChanged = JSON.stringify(job.promptAlerts) !== JSON.stringify(promptAlerts);
        if (
          changes(job, fields, companyId) ||
          name !== job.company ||
          source !== job.source ||
          alertsChanged
        ) {
          const row = {
            ...job,
            ...fields,
            company: name,
            companyId,
            source,
            listed: true,
            promptAlerts: [...promptAlerts],
            updatedAt: at,
          };
          written.push(jobChange(yield* saveJob(db, row)));
        }
      } else if (
        suits({ ...posting, company: company.name }, preferences) &&
        !dismissed.has(key) &&
        !index.holds({ company: company.name, title: posting.title, postingKey: key }) &&
        !screening.rejectedKeys.has(key)
      ) {
        const promptAlerts = reconcilePromptAlerts(
          [],
          {
            company: company.name,
            title: fields.title,
            department: fields.department,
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
  at: Date,
  screening: ScreeningOutcome = emptyScreening,
) {
  return Effect.gen(function* () {
    const keyed = postings.map((posting) => ({
      posting,
      key: postingKeyOf(board, posting.postingId),
    }));
    const kept = keyed.filter(
      ({ posting, key }) =>
        suits({ ...posting, company: company.name }, preferences) &&
        !screening.rejectedKeys.has(key),
    ).length;
    const onBoard = new Set(keyed.map((item) => item.key));
    const gone = (yield* jobsOfCompany(db, company.organizationId, company.id)).filter(
      (job) => job.listed && !onBoard.has(job.postingKey),
    );
    const sizeOfKept = (item: Keyed) =>
      sizeOfJob({
        ...boardFields(item.posting, company.boardUrl),
        company: company.name,
        stealthAlerts: item.posting.stealthAlerts,
      }) + sizeOfFit(screening.quickFits.get(item.key));
    const writes: Array<PartWrite> = [
      ...partsOf(keyed, sizeOfKept).map(
        (part): PartWrite =>
          (tx, current) =>
            writePostings(tx, current, part, preferences, at, screening),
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
