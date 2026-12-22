import type { FitDepth } from '@repo/jobs/contract/fit-checks';
import * as FitJobs from '@repo/jobs/contract/fit-jobs';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import * as DeepAttempts from '@repo/jobs/repo/deep-attempts';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs from '@repo/jobs/repo/jobs';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import * as Publication from '@repo/jobs/service/publication.server';
import type { SqlDatabase } from '@repo/sync/service/database';
import type { Change } from '@repo/sync/types/protocol';
import { Clock, Effect } from 'effect';

/** Revision snapshot used to prevent stale workers from resurrecting cleared alerts. */
export type ListingSnapshot = {
  readonly title: string;
  readonly company: string;
  readonly place?: string;
  readonly posting: string;
};

/** Captures the listing fields checked for mid-run edits before committing worker results. */
export const listingSnapshotOf = (
  job: Pick<JobRow, 'title' | 'company' | 'place' | 'posting'>,
): ListingSnapshot => ({
  title: job.title,
  company: job.company,
  place: job.place,
  posting: job.posting,
});

const matchesListingRevision = (job: JobRow, expected?: ListingSnapshot): boolean =>
  !expected ||
  (job.title === expected.title &&
    job.company === expected.company &&
    (expected.place === undefined || job.place === expected.place) &&
    job.posting === expected.posting);

/**
 * Whether a listing leaves no usable text after scrubbing prompt injections,
 * either because every line was scrubbed or because stealth HTML/Unicode extraction
 * emptied the posting while leaving an ingestion-owned stealth alert.
 */
export const isAllInjectionPosting = (
  job: Pick<JobRow, 'title' | 'company' | 'posting' | 'promptAlerts'>,
): boolean => {
  const alerts = PromptGuard.unboundedListingAlerts(job);
  if (job.posting.trim() !== '') {
    return PromptGuard.scrubListingWithAlerts(job, alerts).posting.trim() === '';
  }
  return alerts.some(
    (alert) =>
      alert.origin !== 'fit' && (alert.kind === 'hidden-html' || alert.kind === 'hidden-unicode'),
  );
};

/** How long a rating run may stay `rating` before a replacement rating may start. */
export const ratingStoppedAfter = 5 * 60 * 1000;

/**
 * Reconciles current job alerts with non-stealth worker detections only when
 * `expectedListing` still matches the stored row. Ingestion owns stealth HTML
 * and Unicode alerts exclusively so stale rating/resume workers cannot restore them.
 */
export function syncJobAlerts(
  tx: SqlDatabase,
  job: JobRow,
  workerAlerts: ReadonlyArray<PromptAlert>,
  expectedListing?: ListingSnapshot,
  fitOverride?: FitRow | null,
) {
  return Effect.gen(function* () {
    const fit =
      fitOverride === undefined ? yield* Fits.findFit(tx, job.organizationId, job.id) : fitOverride;
    const liveWorkerAlerts = matchesListingRevision(job, expectedListing)
      ? workerAlerts.filter(
          (alert) => alert.kind !== 'hidden-html' && alert.kind !== 'hidden-unicode',
        )
      : [];
    const next = PromptGuard.reconcilePromptAlerts(
      [...job.promptAlerts, ...liveWorkerAlerts],
      job,
      undefined,
      false,
      fit,
    );
    if (JSON.stringify(job.promptAlerts) === JSON.stringify(next)) {
      return { job, changes: [] as const };
    }
    const saved = yield* Jobs.saveJob(tx, { ...job, promptAlerts: [...next] });
    return { job: saved, changes: [Jobs.jobChange(saved)] as const };
  });
}

/**
 * Releases a stranded `'rating'` row only when owned by `expectedRequestedAt` and the
 * listing changed mid-flight: first ratings delete their blank placeholder so the UI stays
 * retryable, while re-ratings restore `state: 'rated'` with the previous score.
 */
function releaseStrandedFit(
  tx: SqlDatabase,
  organizationId: string,
  jobId: string,
  expectedRequestedAt?: number,
) {
  return Effect.gen(function* () {
    const existing = yield* Fits.findFit(tx, organizationId, jobId);
    if (
      existing?.state !== 'rating' ||
      expectedRequestedAt === undefined ||
      existing.requestedAt.getTime() !== expectedRequestedAt
    ) {
      return [];
    }
    if (existing.ratedAt === null) {
      const deleted = yield* Fits.deleteFitRow(tx, organizationId, jobId);
      return deleted.map(Fits.fitRemoval);
    }
    const restored = yield* Fits.saveFit(tx, { ...existing, state: 'rated' });
    return [Fits.fitChange(restored)];
  });
}

/** Claims a per-job start slot only when no active rating or prior auto-rating owns the fit row. */
export function claimAutoRating(
  organizationId: string,
  jobId: string,
  key: string,
  asked: boolean,
  expectedListing: ListingSnapshot,
  makeBlankFit: (organizationId: string, id: string, at: Date) => FitRow,
  allowQuickUpgrade = false,
  deep = true,
) {
  return Effect.gen(function* () {
    let startedAt: number | undefined;
    yield* Publication.commitAsSystem(organizationId, `${key}:start`, (tx) =>
      Effect.gen(function* () {
        const currentJob = yield* Jobs.findJob(tx, organizationId, jobId);
        if (!currentJob || !matchesListingRevision(currentJob, expectedListing)) {
          return [];
        }
        const at = new Date(yield* Clock.currentTimeMillis);
        const existing = yield* Fits.findFit(tx, organizationId, jobId);
        const alreadyRated =
          !asked &&
          existing?.state === 'rated' &&
          !(allowQuickUpgrade && existing.depth === 'quick');
        if (
          (existing?.state === 'rating' &&
            at.getTime() - existing.requestedAt.getTime() < ratingStoppedAfter) ||
          alreadyRated
        ) {
          return [];
        }
        const { changes: jobChanges } = yield* syncJobAlerts(tx, currentJob, [], expectedListing);
        const base = existing ?? makeBlankFit(organizationId, jobId, at);
        const defaultDepth: FitDepth = deep ? 'deep' : 'quick';
        if (deep) {
          yield* DeepAttempts.preserveLegacyDeepAttempt(tx, existing);
          yield* DeepAttempts.recordDeepAttempt(tx, {
            organizationId,
            id: `${key}:start`,
            jobId,
            requestedAt: at,
          });
        }
        const saved = yield* Fits.saveFit(tx, {
          ...base,
          state: 'rating',
          problem: '',
          depth: existing ? existing.depth : defaultDepth,
          requestedAt: at,
          deepRequestedAt: deep ? at : (existing?.deepRequestedAt ?? null),
        });
        startedAt = saved.requestedAt.getTime();
        return [...jobChanges, Fits.fitChange(saved)];
      }),
    );
    return startedAt === undefined
      ? { claimed: false as const }
      : { claimed: true as const, requestedAt: startedAt };
  });
}

/** Releases an automatic run's own `'rating'` row when a retry hits a non-rating problem. */
export function releaseAutoProblem(
  organizationId: string,
  jobId: string,
  key: string,
  expectedListing: ListingSnapshot,
  expectedRequestedAt: number,
) {
  return Publication.commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const currentJob = yield* Jobs.findJob(tx, organizationId, jobId);
      if (!currentJob) {
        return [];
      }
      const { changes: jobChanges } = matchesListingRevision(currentJob, expectedListing)
        ? yield* syncJobAlerts(tx, currentJob, [], expectedListing)
        : { changes: [] as const };
      const released = yield* releaseStrandedFit(tx, organizationId, jobId, expectedRequestedAt);
      return [...jobChanges, ...released];
    }),
  );
}

/** Commits a fit outcome only if the listing still matches and the request still owns the fit row. */
export function commitFitOutcome<E, R>(
  organizationId: string,
  jobId: string,
  key: string,
  asked: boolean,
  makeRow: (base: FitRow, at: Date) => FitRow,
  alerts: ReadonlyArray<PromptAlert>,
  expectedListing: ListingSnapshot | undefined,
  expectedRequestedAt: number | undefined,
  makeBlankFit: (organizationId: string, id: string, at: Date) => FitRow,
  afterSave: (tx: SqlDatabase, job: JobRow) => Effect.Effect<ReadonlyArray<Change>, E, R>,
  allowQuickUpgrade = false,
) {
  return Publication.commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const currentJob = yield* Jobs.findJob(tx, organizationId, jobId);
      if (!currentJob) {
        return [];
      }
      if (!matchesListingRevision(currentJob, expectedListing)) {
        return yield* releaseStrandedFit(tx, organizationId, jobId, expectedRequestedAt);
      }
      const existing = yield* Fits.findFit(tx, organizationId, jobId);
      const at = new Date(yield* Clock.currentTimeMillis);
      const alreadyRated =
        !asked && existing?.state === 'rated' && !(allowQuickUpgrade && existing.depth === 'quick');
      if (expectedRequestedAt !== undefined) {
        if (
          existing?.state !== 'rating' ||
          existing.requestedAt.getTime() !== expectedRequestedAt
        ) {
          return [];
        }
      } else if (
        (existing?.state === 'rating' &&
          at.getTime() - existing.requestedAt.getTime() < ratingStoppedAfter) ||
        alreadyRated
      ) {
        return [];
      }
      const base = existing ?? makeBlankFit(organizationId, jobId, at);
      const savedFit = yield* Fits.saveFit(tx, makeRow(base, at));
      const { job: savedJob, changes: jobChanges } = yield* syncJobAlerts(
        tx,
        currentJob,
        alerts,
        expectedListing,
        savedFit,
      );
      const change = Fits.fitChange(savedFit);
      const extra = yield* afterSave(tx, savedJob);
      return [...jobChanges, change, ...extra];
    }),
  );
}

/** Writes whether the model is connected, when the stored status says otherwise. */
export function writeFitStatus(organizationId: string, connected: boolean, key: string) {
  return Publication.commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* Fits.findFitStatus(tx, organizationId);
      if (current?.connected === connected) {
        return [];
      }
      const row = {
        id: FitJobs.fitStatusId,
        organizationId,
        connected,
        checkedAt: new Date(yield* Clock.currentTimeMillis),
      };
      return [Fits.fitStatusChange(yield* Fits.saveFitStatus(tx, row))];
    }),
  );
}

/** Persists non-stealth worker alerts for a job in its own system commit when needed. */
export function commitJobAlerts(
  organizationId: string,
  jobId: string,
  workerAlerts: ReadonlyArray<PromptAlert>,
  key: string,
  expectedListing?: ListingSnapshot,
) {
  return Publication.commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* Jobs.findJob(tx, organizationId, jobId);
      if (!current) {
        return [];
      }
      const { changes } = yield* syncJobAlerts(tx, current, workerAlerts, expectedListing);
      return [...changes];
    }),
  );
}
