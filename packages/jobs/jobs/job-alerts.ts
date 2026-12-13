import { fitStatusId } from '@repo/jobs/contract/jobs';
import {
  mergePromptAlerts,
  reconcilePromptAlerts,
  scrubListingWithAlerts,
  unboundedJobFitAlerts,
} from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import {
  deleteFitRow,
  findFit,
  findFitStatus,
  fitChange,
  fitRemoval,
  fitStatusChange,
  saveFit,
  saveFitStatus,
} from '@repo/jobs/repo/fits';
import { findJob, jobChange, saveJob } from '@repo/jobs/repo/jobs';
import type { JobRow } from '@repo/jobs/repo/schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Clock, Effect } from 'effect';

/** Revision snapshot used to prevent stale workers from resurrecting cleared alerts. */
export type ListingSnapshot = {
  readonly title: string;
  readonly company: string;
  readonly posting: string;
};

export const matchesListingRevision = (job: JobRow, expected?: ListingSnapshot): boolean =>
  !expected ||
  (job.title === expected.title &&
    job.company === expected.company &&
    job.posting === expected.posting);

/**
 * Whether a listing leaves no usable text after scrubbing prompt injections,
 * either because every line was scrubbed or because stealth HTML/Unicode extraction
 * emptied the posting while leaving an ingestion-owned stealth alert.
 */
export const isAllInjectionPosting = (
  job: Pick<JobRow, 'title' | 'company' | 'posting' | 'promptAlerts'>,
): boolean => {
  const alerts = unboundedJobFitAlerts(job);
  if (job.posting.trim() !== '') {
    return scrubListingWithAlerts(job, alerts).posting.trim() === '';
  }
  return alerts.some((alert) => alert.kind === 'hidden-html' || alert.kind === 'hidden-unicode');
};

/**
 * Releases a stranded `'rating'` row when the job's listing changed mid-flight:
 * first ratings delete their blank placeholder so the UI stays retryable, while
 * re-ratings restore `state: 'rated'` with the previous score.
 */
export function releaseStrandedFit(tx: DrizzleDatabase, organizationId: string, jobId: string) {
  return Effect.gen(function* () {
    const existing = yield* findFit(tx, organizationId, jobId);
    if (existing?.state !== 'rating') {
      return [];
    }
    if (existing.ratedAt === null) {
      const deleted = yield* deleteFitRow(tx, organizationId, jobId);
      return deleted.map(fitRemoval);
    }
    const restored = yield* saveFit(tx, { ...existing, state: 'rated' });
    return [fitChange(restored)];
  });
}

/** Writes whether the model is connected, when the stored status says otherwise. */
export function writeFitStatus(organizationId: string, connected: boolean, key: string) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* findFitStatus(tx, organizationId);
      if (current?.connected === connected) {
        return [];
      }
      const row = {
        id: fitStatusId,
        organizationId,
        connected,
        checkedAt: new Date(yield* Clock.currentTimeMillis),
      };
      return [fitStatusChange(yield* saveFitStatus(tx, row))];
    }),
  );
}

/**
 * Reconciles current job alerts with non-stealth worker detections only when
 * `expectedListing` still matches the stored row. Ingestion owns stealth HTML
 * and Unicode alerts exclusively so stale rating/resume workers cannot restore them.
 */
export function syncJobAlerts(
  tx: DrizzleDatabase,
  job: JobRow,
  workerAlerts: ReadonlyArray<PromptAlert>,
  expectedListing?: ListingSnapshot,
) {
  return Effect.gen(function* () {
    const liveWorkerAlerts = matchesListingRevision(job, expectedListing)
      ? workerAlerts.filter(
          (alert) => alert.kind !== 'hidden-html' && alert.kind !== 'hidden-unicode',
        )
      : [];
    const next = reconcilePromptAlerts(mergePromptAlerts(job.promptAlerts, liveWorkerAlerts), job);
    if (JSON.stringify(job.promptAlerts) === JSON.stringify(next)) {
      return { job, changes: [] as const };
    }
    const saved = yield* saveJob(tx, { ...job, promptAlerts: [...next] });
    return { job: saved, changes: [jobChange(saved)] as const };
  });
}

/** Persists non-stealth worker alerts for a job in its own system commit when needed. */
export function commitJobAlerts(
  organizationId: string,
  jobId: string,
  workerAlerts: ReadonlyArray<PromptAlert>,
  key: string,
  expectedListing?: ListingSnapshot,
) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* findJob(tx, organizationId, jobId);
      if (!current) {
        return [];
      }
      const { changes } = yield* syncJobAlerts(tx, current, workerAlerts, expectedListing);
      return [...changes];
    }),
  );
}
