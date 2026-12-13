import { outboxJobs } from '@repo/sync/repo/schema';
import type { JobRow } from '@repo/sync/repo/schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { and, eq, gt, inArray, lt, lte, min, or, sql } from 'drizzle-orm';
import { Effect } from 'effect';

/** A job to write in the outbox. */
export type NewJob = {
  readonly id: string;
  readonly organizationId: string | null;
  readonly name: string;
  readonly payload: unknown;
  readonly runAt: Date;
};

/** Writes a job. A job with the same ID already in the outbox stays as it is. */
export function insertJob(db: DrizzleDatabase, job: NewJob, now: Date) {
  return db
    .insert(outboxJobs)
    .values({ ...job, status: 'pending', attempts: 0, createdAt: now })
    .onConflictDoNothing();
}

/** A pending job that is due, or a running job whose lock ended, because its server stopped. */
const due = (now: Date) =>
  or(
    and(eq(outboxJobs.status, 'pending'), lte(outboxJobs.runAt, now)),
    and(eq(outboxJobs.status, 'running'), lt(outboxJobs.lockedUntil, now)),
  );

/**
 * Claims up to `limit` due jobs and marks them running until `lockedUntil`.
 * A running job whose lock ended, because its server stopped, is due again.
 * The claim counts the attempt, so a job that stops its run before it fails,
 * such as one that ends the invocation, still uses up its attempts. Each
 * returned row holds the count with this attempt.
 * One object claims, so the claim needs no row lock: one statement picks the
 * due jobs in a subquery and marks them, with no list of IDs to bind.
 */
export function claimJobs(db: DrizzleDatabase, now: Date, lockedUntil: Date, limit: number) {
  return db
    .update(outboxJobs)
    .set({ status: 'running', lockedUntil, attempts: sql`${outboxJobs.attempts} + 1` })
    .where(
      inArray(
        outboxJobs.id,
        db
          .select({ id: outboxJobs.id })
          .from(outboxJobs)
          .where(due(now))
          .orderBy(outboxJobs.runAt)
          .limit(limit),
      ),
    )
    .returning()
    .pipe(
      Effect.map((claimed): ReadonlyArray<JobRow> =>
        claimed.toSorted((a, b) => a.runAt.getTime() - b.runAt.getTime()),
      ),
    );
}

/**
 * When the next job falls due: the earliest `run_at` of a pending job, or
 * `locked_until` of a running one, since a job whose lock ends is due again.
 * `undefined` when the outbox holds neither. The alarm of the object wakes
 * then.
 */
export function nextJobAt(db: DrizzleDatabase) {
  return Effect.all([
    db
      .select({ at: min(outboxJobs.runAt) })
      .from(outboxJobs)
      .where(eq(outboxJobs.status, 'pending')),
    db
      .select({ at: min(outboxJobs.lockedUntil) })
      .from(outboxJobs)
      .where(eq(outboxJobs.status, 'running')),
  ]).pipe(
    Effect.map(([pending, running]) => {
      const times = [pending[0]?.at, running[0]?.at].flatMap((at) => (at ? [at.getTime()] : []));
      return times.length === 0 ? undefined : new Date(Math.min(...times));
    }),
  );
}

/** Marks a job done. */
export function finishJob(db: DrizzleDatabase, id: string, now: Date) {
  return db
    .update(outboxJobs)
    .set({ status: 'done', lockedUntil: null, lastError: null, finishedAt: now })
    .where(eq(outboxJobs.id, id));
}

/**
 * Records a failed attempt, which the claim counted. The job runs again at
 * `retryAt`, or stays `failed` when `retryAt` is `null`, for a person to read
 * `last_error`.
 */
export function failJob(
  db: DrizzleDatabase,
  job: JobRow,
  error: string,
  retryAt: Date | null,
  now: Date,
) {
  return db
    .update(outboxJobs)
    .set(
      retryAt
        ? {
            status: 'pending',
            runAt: retryAt,
            lockedUntil: null,
            lastError: error,
          }
        : {
            status: 'failed',
            lockedUntil: null,
            lastError: error,
            finishedAt: now,
          },
    )
    .where(eq(outboxJobs.id, job.id));
}

/** Deletes done jobs that finished before `before`. Failed jobs stay for a person to read. */
export function deleteDoneJobs(db: DrizzleDatabase, before: Date) {
  return db
    .delete(outboxJobs)
    .where(and(eq(outboxJobs.status, 'done'), lt(outboxJobs.finishedAt, before)));
}

/** Every job of one name. Tests read it. */
export function jobsNamed(db: DrizzleDatabase, name: string) {
  return db.select().from(outboxJobs).where(eq(outboxJobs.name, name));
}

/** Whether a job with a strictly later insert order matching `match` exists for `organizationId` and `name`. */
export function hasNewerJob(
  db: DrizzleDatabase,
  organizationId: string,
  name: string,
  afterJobId: string,
  match: (payload: unknown) => boolean,
) {
  return Effect.gen(function* () {
    const [current] = yield* db
      .select({ rowid: sql<number>`rowid` })
      .from(outboxJobs)
      .where(and(eq(outboxJobs.id, afterJobId), eq(outboxJobs.organizationId, organizationId)));
    if (!current) {
      return false;
    }
    const later = yield* db
      .select({ payload: outboxJobs.payload })
      .from(outboxJobs)
      .where(
        and(
          eq(outboxJobs.organizationId, organizationId),
          eq(outboxJobs.name, name),
          gt(sql<number>`rowid`, current.rowid),
        ),
      );
    return later.some((row) => match(row.payload));
  });
}
