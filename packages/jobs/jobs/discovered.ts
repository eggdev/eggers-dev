import type { Board } from '@repo/jobs/contract/boards';
import { postingKeyOf } from '@repo/jobs/contract/boards';
import { jobIndexOf } from '@repo/jobs/contract/dedupe';
import { jobRecord } from '@repo/jobs/contract/jobs';
import { suits } from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import { reconcilePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import type { SourceId } from '@repo/jobs/contract/sources';
import { partKeyOf, partsOf, sizeOfFit, sizeOfJob } from '@repo/jobs/jobs/commit-parts';
import { rateNewJobs } from '@repo/jobs/jobs/rate-job';
import { defaultScreenBudgetMs } from '@repo/jobs/jobs/screen-budget';
import type { ScreenOptions } from '@repo/jobs/jobs/screen-budget';
import { emptyScreening, screenDiscovered } from '@repo/jobs/jobs/screen-discovered';
import type { ScreeningOutcome, TriageCandidate } from '@repo/jobs/jobs/screen-discovered';
import { dismissedAmong } from '@repo/jobs/repo/dismissed';
import { findFit, fitChange, saveFit } from '@repo/jobs/repo/fits';
import { jobChange, saveJob, unappliedJob } from '@repo/jobs/repo/jobs';
import type { JobRow, SourceRow } from '@repo/jobs/repo/schema';
import { findSource, jobKeysOf, saveSource, sourceChange } from '@repo/jobs/repo/sources';
import { saveScreenedAndRefreshDigest } from '@repo/jobs/repo/triage-digest';
import type { KeepPosting, Posting } from '@repo/jobs/service/postings';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Outbox } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Clock, Effect } from 'effect';

/*
 * What the three discovery sources share: a found posting as one shape, the
 * write that adds only the postings the organization does not hold yet, the
 * state of a source, and the rating of what a read found.
 */

export const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis)));

/** A posting that a source found, before it is a job. `postingKey` is never ''. */
export type Found = {
  readonly source: SourceId;
  readonly postingKey: string;
  readonly company: string;
  readonly title: string;
  readonly place: string;
  readonly posting: string;
  readonly url: string;
  readonly postedAt: string;
  readonly closesAt: string;
  readonly workplace: JobRow['workplace'];
  readonly employment: string;
  readonly department: string;
  readonly pay: string;
  readonly stealthAlerts?: ReadonlyArray<PromptAlert>;
};

/** A posting of a job board as a found posting of a source. */
export function foundOfPosting(
  source: SourceId,
  board: Board,
  company: string,
  posting: Posting,
  fallbackUrl: string,
): Found {
  return {
    source,
    postingKey: postingKeyOf(board, posting.postingId),
    company,
    title: posting.title,
    place: posting.place,
    posting: posting.posting,
    url: posting.url || fallbackUrl,
    postedAt: posting.postedAt,
    closesAt: posting.closesAt,
    workplace: posting.workplace,
    employment: posting.employment,
    department: posting.department,
    pay: posting.pay,
    ...(posting.stealthAlerts?.length ? { stealthAlerts: posting.stealthAlerts } : {}),
  };
}

/** Which postings of a board suit the preferences, by their title, place and remote mark. */
export function suitsFor(company: string, preferences: PreferenceLists): KeepPosting {
  return (head) => suits({ ...head, company }, preferences);
}

function jobOf(organizationId: string, found: Found, at: Date): JobRow {
  return {
    ...unappliedJob,
    id: `${found.source}:${found.postingKey}`,
    organizationId,
    company: found.company,
    title: found.title,
    place: found.place,
    posting: found.posting,
    url: found.url,
    source: found.source,
    postingKey: found.postingKey,
    companyId: '',
    stage: 'Found',
    listed: true,
    readState: 'done',
    readProblem: '',
    foundAt: at,
    updatedAt: at,
    postedAt: found.postedAt === '' ? null : new Date(found.postedAt),
    closesAt: found.closesAt === '' ? null : new Date(found.closesAt),
    workplace: found.workplace,
    employment: found.employment,
    department: found.department,
    pay: found.pay,
    promptAlerts: [
      ...reconcilePromptAlerts(
        [],
        {
          title: found.title,
          company: found.company,
          department: found.department,
          place: found.place,
          posting: found.posting,
        },
        found.stealthAlerts,
      ),
    ],
  };
}

/** Counts newly saved jobs among a list of sync changes (ignoring paired quick fits). */
export function countAddedJobs(changes: ReadonlyArray<Change>): number {
  return changes.filter((change) => change.model === jobRecord.name).length;
}

/**
 * Screens new unheld, undismissed found postings via Laya outside a commit
 * transaction, so repeated runs skip off-target roles before inserting into `jobs_jobs`.
 */
export function screenFound(
  organizationId: string,
  found: ReadonlyArray<Found>,
  at: Date,
  options?: ScreenOptions,
) {
  return Effect.gen(function* () {
    if (found.length === 0) {
      return emptyScreening;
    }
    const db = yield* Database;
    const index = jobIndexOf(yield* jobKeysOf(db, organizationId));
    const dismissed = yield* dismissedAmong(
      db,
      organizationId,
      found.map((item) => item.postingKey),
    );
    const candidates: Array<TriageCandidate> = [];
    const seenKeys = new Set<string>();
    for (const item of found) {
      if (seenKeys.has(item.postingKey) || dismissed.has(item.postingKey) || index.holds(item)) {
        continue;
      }
      seenKeys.add(item.postingKey);
      candidates.push({
        jobId: `${item.source}:${item.postingKey}`,
        postingKey: item.postingKey,
        company: item.company,
        title: item.title,
        place: item.place,
        posting: item.posting,
        department: item.department,
        url: item.url,
        workplace: item.workplace,
        employment: item.employment,
        pay: item.pay,
        ...(item.stealthAlerts?.length ? { stealthAlerts: item.stealthAlerts } : {}),
      });
    }
    return yield* screenDiscovered(organizationId, candidates, at, options);
  });
}

/**
 * Adds the found postings that the organization does not hold, as jobs at
 * Found: none it holds by board key or by company and title, none the owner
 * deleted, none rejected or deferred by rapid triage, and each once. It returns the changes.
 */
export function addFound(
  db: DrizzleDatabase,
  organizationId: string,
  found: ReadonlyArray<Found>,
  at: Date,
  screening: ScreeningOutcome = emptyScreening,
) {
  return Effect.gen(function* () {
    if (found.length === 0) {
      return [];
    }
    const index = jobIndexOf(yield* jobKeysOf(db, organizationId));
    const dismissed = yield* dismissedAmong(
      db,
      organizationId,
      found.map((item) => item.postingKey),
    );
    const written: Array<Change> = [];
    for (const item of found) {
      if (
        dismissed.has(item.postingKey) ||
        index.holds(item) ||
        screening.rejectedKeys.has(item.postingKey) ||
        screening.deferredKeys.has(item.postingKey)
      ) {
        continue;
      }
      index.add(item);
      const job = yield* saveJob(db, jobOf(organizationId, item, at));
      written.push(jobChange(job));
      const quickFit = screening.quickFits.get(item.postingKey);
      if (quickFit && !(yield* findFit(db, organizationId, job.id))) {
        written.push(fitChange(yield* saveFit(db, quickFit)));
      }
    }
    return written;
  });
}

/**
 * Commits the found postings in parts under the budget of one commit, each
 * keyed by its sorted posting keys so retries after partial commits never
 * skip remaining postings when chunk boundaries shift.
 */
export function commitFound(
  organizationId: string,
  key: string,
  found: ReadonlyArray<Found>,
  at: Date,
) {
  return Effect.gen(function* () {
    const screening = yield* screenFound(organizationId, found, at, {
      maxDurationMs: defaultScreenBudgetMs,
      onBudgetExceeded: 'keep',
    });
    const kept = found.filter(
      (item) =>
        !screening.rejectedKeys.has(item.postingKey) &&
        !screening.deferredKeys.has(item.postingKey),
    );
    const parts = partsOf(
      kept,
      (item) => sizeOfJob(item) + sizeOfFit(screening.quickFits.get(item.postingKey)),
    );
    let added = 0;
    for (const part of parts) {
      const partKey = partKeyOf(
        key,
        'add',
        part.map((item) => item.postingKey),
      );
      let partAdded = 0;
      yield* commitAsSystem(organizationId, partKey, (tx) =>
        Effect.gen(function* () {
          const changes = yield* addFound(tx, organizationId, part, at, screening);
          partAdded = countAddedJobs(changes);
          return changes;
        }),
      );
      added += partAdded;
    }
    if (screening.screenedRows.length > 0) {
      yield* commitAsSystem(organizationId, `${key}:screened`, (tx) =>
        saveScreenedAndRefreshDigest(tx, organizationId, screening.screenedRows, at),
      );
    }
    return added;
  });
}

/** Changes the state of a source in its own commit, from the row as it is in that commit. */
export function commitSource(
  organizationId: string,
  id: SourceId,
  key: string,
  change: (row: SourceRow, at: Date) => SourceRow,
) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const at = yield* now;
      const row = yield* findSource(tx, organizationId, id, at);
      const digestChanges = yield* saveScreenedAndRefreshDigest(tx, organizationId, [], at);
      return [
        sourceChange(yield* saveSource(tx, { ...change(row, at), updatedAt: at })),
        ...digestChanges,
      ];
    }),
  );
}

/** The state of a source, outside a commit, for the decision whether to read at all. */
export function sourceOf(organizationId: string, id: SourceId) {
  return Effect.gen(function* () {
    return yield* findSource(yield* Database, organizationId, id, yield* now);
  });
}

/**
 * Asks for the fit rating of the jobs that a read found since `since`. The
 * rating job keeps its caps: 25 a run and 100 in a day, the freshest and
 * best title matches first.
 */
export function rateFound(organizationId: string, since: Date, run: string) {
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
