import {
  mergePromptAlerts,
  reconcilePromptAlerts,
  scrubListingWithAlerts,
  unboundedJobFitAlerts,
} from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import { findJob, jobChange, saveJob } from '@repo/jobs/repo/jobs';
import type { JobRow } from '@repo/jobs/repo/schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Effect } from 'effect';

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

/** Whether a non-empty listing leaves zero usable posting text after scrubbing all prompt injections. */
export const isAllInjectionPosting = (
  job: Pick<JobRow, 'title' | 'company' | 'posting' | 'promptAlerts'>,
): boolean =>
  job.posting.trim() !== '' &&
  scrubListingWithAlerts(job, unboundedJobFitAlerts(job)).posting.trim() === '';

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
