import { mergePromptAlerts, reconcilePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import { findJob, jobChange, saveJob } from '@repo/jobs/repo/jobs';
import type { JobRow } from '@repo/jobs/repo/schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Effect } from 'effect';

/** Reconciles stored/new alerts on a job row and emits a `jobChange` only when changed. */
export function syncJobAlerts(
  tx: DrizzleDatabase,
  job: JobRow,
  alerts: ReadonlyArray<PromptAlert>,
) {
  return Effect.gen(function* () {
    const next = reconcilePromptAlerts(mergePromptAlerts(job.promptAlerts, alerts), job);
    if (JSON.stringify(job.promptAlerts) === JSON.stringify(next)) {
      return { job, changes: [] as const };
    }
    const saved = yield* saveJob(tx, { ...job, promptAlerts: [...next] });
    return { job: saved, changes: [jobChange(saved)] as const };
  });
}

/** Persists newly detected alerts for a job in its own system commit when needed. */
export function commitJobAlerts(
  organizationId: string,
  jobId: string,
  alerts: ReadonlyArray<PromptAlert>,
  key: string,
) {
  if (alerts.length === 0) {
    return Effect.void;
  }
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* findJob(tx, organizationId, jobId);
      if (!current) {
        return [];
      }
      const { changes } = yield* syncJobAlerts(tx, current, alerts);
      return [...changes];
    }),
  );
}
