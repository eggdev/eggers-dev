import type { DeepAttemptRow } from '@repo/jobs/repo/rows-boards';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

/** Records one deep LLM attempt idempotently by attempt key for daily-cap accounting. */
export function recordDeepAttempt(db: SyncDb.SqlDatabase, row: DeepAttemptRow) {
  return db.unsafe(
    `INSERT INTO jobs_deep_attempts (organization_id, id, job_id, requested_at)
     VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    [row.organizationId, row.id, row.jobId, SyncDb.toMs(row.requestedAt)],
  );
}

/** Backfills a migrated legacy deep fit into `jobs_deep_attempts` before overwriting `jobs_fits`. */
export function preserveLegacyDeepAttempt(db: SyncDb.SqlDatabase, existing: FitRow | undefined) {
  return Effect.gen(function* () {
    if (!existing || existing.stops.length > 0) {
      return;
    }
    const legacyAt =
      existing.deepRequestedAt ?? (existing.depth === 'deep' ? existing.requestedAt : null);
    if (legacyAt === null) {
      return;
    }
    const recorded = yield* db.unsafe(
      'SELECT 1 FROM jobs_deep_attempts WHERE organization_id = ? AND job_id = ? AND requested_at = ? LIMIT 1',
      [existing.organizationId, existing.id, SyncDb.toMs(legacyAt)],
    );
    if (recorded.length > 0) {
      return;
    }
    yield* recordDeepAttempt(db, {
      organizationId: existing.organizationId,
      id: `legacy:${existing.organizationId}:${existing.id}:${legacyAt.getTime()}`,
      jobId: existing.id,
      requestedAt: legacyAt,
    });
  });
}

/** Counts deep LLM attempts since `since` plus pre-table legacy `jobs_fits` deep rows. */
export function countDeepAttemptsSince(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  since: Date,
) {
  return Effect.gen(function* () {
    const cutoff = SyncDb.toMs(since);
    const attempts = yield* db.unsafe<{ job_id: string; requested_at: number }>(
      'SELECT job_id, requested_at FROM jobs_deep_attempts WHERE organization_id = ? AND requested_at >= ?',
      [organizationId, cutoff],
    );
    const loggedKeys = new Set(
      attempts.map((attempt) => `${attempt.job_id}:${attempt.requested_at}`),
    );
    const fits = yield* db.unsafe<{ id: string; attempt_at: number }>(
      `SELECT id, coalesce(deep_requested_at, requested_at) AS attempt_at FROM jobs_fits
       WHERE organization_id = ? AND stops = '[]'
         AND (deep_requested_at >= ? OR (deep_requested_at IS NULL AND depth = 'deep' AND requested_at >= ?))`,
      [organizationId, cutoff, cutoff],
    );
    return (
      loggedKeys.size + fits.filter((fit) => !loggedKeys.has(`${fit.id}:${fit.attempt_at}`)).length
    );
  });
}
