import { jobsFits } from '@repo/jobs/repo/schema';
import { jobsDeepAttempts } from '@repo/jobs/repo/triage-schema';
import type { DeepAttemptRow } from '@repo/jobs/repo/triage-schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { and, eq, gte, or, sql } from 'drizzle-orm';
import { Effect } from 'effect';

/** Records one deep LLM attempt idempotently by attempt key for daily-cap accounting. */
export function recordDeepAttempt(db: DrizzleDatabase, row: DeepAttemptRow) {
  return db.insert(jobsDeepAttempts).values(row).onConflictDoNothing();
}

/** Counts deep LLM attempts since `since` plus pre-table legacy `jobs_fits` deep rows. */
export function countDeepAttemptsSince(db: DrizzleDatabase, organizationId: string, since: Date) {
  return Effect.gen(function* () {
    const attempts = yield* db
      .select({ id: jobsDeepAttempts.id, jobId: jobsDeepAttempts.jobId })
      .from(jobsDeepAttempts)
      .where(
        and(
          eq(jobsDeepAttempts.organizationId, organizationId),
          gte(jobsDeepAttempts.requestedAt, since),
        ),
      );
    const loggedJobIds = new Set(attempts.map((attempt) => attempt.jobId));
    const fitRows = yield* db
      .select({ id: jobsFits.id })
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
    return attempts.length + fitRows.filter((row) => !loggedJobIds.has(row.id)).length;
  });
}
