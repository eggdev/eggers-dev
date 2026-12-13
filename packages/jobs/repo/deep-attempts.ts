import { jobsFits } from '@repo/jobs/repo/schema';
import type { FitRow } from '@repo/jobs/repo/schema';
import { jobsDeepAttempts } from '@repo/jobs/repo/triage-schema';
import type { DeepAttemptRow } from '@repo/jobs/repo/triage-schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { and, eq, gte, or, sql } from 'drizzle-orm';
import { Effect } from 'effect';

/** Records one deep LLM attempt idempotently by attempt key for daily-cap accounting. */
export function recordDeepAttempt(db: DrizzleDatabase, row: DeepAttemptRow) {
  return db.insert(jobsDeepAttempts).values(row).onConflictDoNothing();
}

/** Backfills a migrated legacy deep fit into `jobs_deep_attempts` before overwriting `jobs_fits`. */
export function preserveLegacyDeepAttempt(db: DrizzleDatabase, existing: FitRow | undefined) {
  return Effect.gen(function* () {
    if (!existing || existing.stops.length > 0) {
      return;
    }
    const legacyAt =
      existing.deepRequestedAt ?? (existing.depth === 'deep' ? existing.requestedAt : null);
    if (legacyAt === null) {
      return;
    }
    const recorded = yield* db
      .select({ id: jobsDeepAttempts.id })
      .from(jobsDeepAttempts)
      .where(
        and(
          eq(jobsDeepAttempts.organizationId, existing.organizationId),
          eq(jobsDeepAttempts.jobId, existing.id),
          eq(jobsDeepAttempts.requestedAt, legacyAt),
        ),
      )
      .limit(1);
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
export function countDeepAttemptsSince(db: DrizzleDatabase, organizationId: string, since: Date) {
  return Effect.gen(function* () {
    const attempts = yield* db
      .select({
        id: jobsDeepAttempts.id,
        jobId: jobsDeepAttempts.jobId,
        requestedAt: jobsDeepAttempts.requestedAt,
      })
      .from(jobsDeepAttempts)
      .where(
        and(
          eq(jobsDeepAttempts.organizationId, organizationId),
          gte(jobsDeepAttempts.requestedAt, since),
        ),
      );
    const loggedKeys = new Set(
      attempts.map((attempt) => `${attempt.jobId}:${attempt.requestedAt.getTime()}`),
    );
    const fitRows = yield* db
      .select({
        id: jobsFits.id,
        depth: jobsFits.depth,
        requestedAt: jobsFits.requestedAt,
        deepRequestedAt: jobsFits.deepRequestedAt,
      })
      .from(jobsFits)
      .where(
        and(
          eq(jobsFits.organizationId, organizationId),
          sql`${jobsFits.stops} = '[]'`,
          or(
            gte(jobsFits.deepRequestedAt, since),
            and(eq(jobsFits.depth, 'deep'), gte(jobsFits.requestedAt, since)),
          ),
        ),
      );
    const unloggedFits = fitRows.filter((row) => {
      const fitAt = row.deepRequestedAt ?? (row.depth === 'deep' ? row.requestedAt : null);
      return fitAt !== null && fitAt >= since && !loggedKeys.has(`${row.id}:${fitAt.getTime()}`);
    });
    return attempts.length + unloggedFits.length;
  });
}
