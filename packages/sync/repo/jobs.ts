import * as Database from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Context, Effect } from 'effect';

/** Tracks outbox enqueue attempts and newly inserted rows within one transaction. */
export type OutboxTracker = {
  attempted: number;
  inserted: number;
};

/** Ambient per-transaction tracker supplied by `EventLog.commit`. */
export const CurrentOutboxTracker = Context.Reference<OutboxTracker | null>(
  'sync/CurrentOutboxTracker',
  { defaultValue: () => null },
);

/** A stored outbox job row. */
export type JobRow = {
  readonly id: string;
  readonly organizationId: string | null;
  readonly name: string;
  readonly payload: unknown;
  readonly status: string;
  readonly attempts: number;
  readonly runAt: Date;
  readonly lockedUntil: Date | null;
  readonly lastError: string | null;
  readonly createdAt: Date;
  readonly finishedAt: Date | null;
};

/** A job to write in the outbox. */
export type NewJob = {
  readonly id: string;
  readonly organizationId: string | null;
  readonly name: string;
  readonly payload: unknown;
  readonly runAt: Date;
};

type RawJobRow = {
  readonly id: unknown;
  readonly organization_id: unknown;
  readonly name: unknown;
  readonly payload: unknown;
  readonly status: unknown;
  readonly attempts: unknown;
  readonly run_at: unknown;
  readonly locked_until: unknown;
  readonly last_error: unknown;
  readonly created_at: unknown;
  readonly finished_at: unknown;
};

function mapJobRow(row: RawJobRow): JobRow {
  return {
    id: Database.asString(row.id),
    organizationId: Database.asNullableString(row.organization_id),
    name: Database.asString(row.name),
    payload: Database.fromJson(row.payload, null),
    status: Database.asString(row.status),
    attempts: Database.asNumber(row.attempts),
    runAt: Database.fromMs(row.run_at),
    lockedUntil: Database.fromNullableMs(row.locked_until),
    lastError: Database.asNullableString(row.last_error),
    createdAt: Database.fromMs(row.created_at),
    finishedAt: Database.fromNullableMs(row.finished_at),
  };
}

/** Total rows currently stored in `sync_jobs`, used to detect outbox-only writes inside a transaction. */
export function jobCount(db: SqlDatabase): Effect.Effect<number, unknown> {
  return db
    .unsafe<{ readonly count: unknown }>(`SELECT COUNT(*) AS count FROM sync_jobs`)
    .pipe(Effect.map((rows) => Database.asNumber(rows[0]?.count)));
}

/** Writes a job and returns whether a new row was inserted. Existing IDs stay unchanged. */
export function insertJob(
  db: SqlDatabase,
  job: NewJob,
  now: Date,
): Effect.Effect<boolean, unknown> {
  return Effect.gen(function* () {
    const rows = yield* db.unsafe<{ readonly id: unknown }>(
      `INSERT INTO sync_jobs (id, organization_id, name, payload, status, attempts, run_at, created_at)
       VALUES (?, ?, ?, ?, 'pending', 0, ?, ?)
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
      [
        job.id,
        job.organizationId,
        job.name,
        Database.toJson(job.payload),
        Database.toMs(job.runAt),
        Database.toMs(now),
      ],
    );
    const inserted = rows.length > 0;
    const tracker = yield* CurrentOutboxTracker;
    if (tracker) {
      tracker.attempted += 1;
      if (inserted) {
        tracker.inserted += 1;
      }
    }
    return inserted;
  });
}

/** Claims up to `limit` due jobs and marks them running until `lockedUntil`. */
export function claimJobs(
  db: SqlDatabase,
  now: Date,
  lockedUntil: Date,
  limit: number,
): Effect.Effect<ReadonlyArray<JobRow>, unknown> {
  const nowMs = Database.toMs(now);
  return db
    .unsafe<RawJobRow>(
      `UPDATE sync_jobs
       SET status = 'running', locked_until = ?, attempts = attempts + 1
       WHERE id IN (
         SELECT id FROM sync_jobs
         WHERE (status = 'pending' AND run_at <= ?)
            OR (status = 'running' AND locked_until < ?)
         ORDER BY run_at ASC
         LIMIT ?
       )
       RETURNING id, organization_id, name, payload, status, attempts, run_at, locked_until, last_error, created_at, finished_at`,
      [Database.toMs(lockedUntil), nowMs, nowMs, limit],
    )
    .pipe(
      Effect.map((rows) =>
        rows.map(mapJobRow).toSorted((a, b) => a.runAt.getTime() - b.runAt.getTime()),
      ),
    );
}

/** Earliest `run_at` of a pending job or `locked_until` of a running job, if any. */
export function nextJobAt(db: SqlDatabase): Effect.Effect<Date | undefined, unknown> {
  return Effect.all([
    db.unsafe<{ readonly at: unknown }>(
      `SELECT MIN(run_at) AS at FROM sync_jobs WHERE status = 'pending'`,
    ),
    db.unsafe<{ readonly at: unknown }>(
      `SELECT MIN(locked_until) AS at FROM sync_jobs WHERE status = 'running'`,
    ),
  ]).pipe(
    Effect.map(([pending, running]) => {
      const times = [pending[0]?.at, running[0]?.at].flatMap((at) =>
        at === null || at === undefined ? [] : [Database.asNumber(at)],
      );
      return times.length === 0 ? undefined : new Date(Math.min(...times));
    }),
  );
}

/** Marks a job done. */
export function finishJob(db: SqlDatabase, id: string, now: Date) {
  return db.unsafe(
    `UPDATE sync_jobs SET status = 'done', locked_until = NULL, last_error = NULL, finished_at = ? WHERE id = ?`,
    [Database.toMs(now), id],
  );
}

/** Records a failed attempt, re-queuing at `retryAt` or marking `failed` when null. */
export function failJob(
  db: SqlDatabase,
  job: JobRow,
  error: string,
  retryAt: Date | null,
  now: Date,
) {
  if (retryAt) {
    return db.unsafe(
      `UPDATE sync_jobs SET status = 'pending', run_at = ?, locked_until = NULL, last_error = ? WHERE id = ?`,
      [Database.toMs(retryAt), error, job.id],
    );
  }
  return db.unsafe(
    `UPDATE sync_jobs SET status = 'failed', locked_until = NULL, last_error = ?, finished_at = ? WHERE id = ?`,
    [error, Database.toNullableMs(now), job.id],
  );
}

/** Deletes done jobs that finished before `before`. Failed jobs stay. */
export function deleteDoneJobs(db: SqlDatabase, before: Date) {
  return db.unsafe(`DELETE FROM sync_jobs WHERE status = 'done' AND finished_at < ?`, [
    Database.toMs(before),
  ]);
}

/** Every job of one name. Tests read it. */
export function jobsNamed(
  db: SqlDatabase,
  name: string,
): Effect.Effect<ReadonlyArray<JobRow>, unknown> {
  return db
    .unsafe<RawJobRow>(
      `SELECT id, organization_id, name, payload, status, attempts, run_at, locked_until, last_error, created_at, finished_at
       FROM sync_jobs WHERE name = ?`,
      [name],
    )
    .pipe(Effect.map((rows) => rows.map(mapJobRow)));
}

/** Whether a job with a strictly later insert order matching `match` exists. */
export function hasNewerJob(
  db: SqlDatabase,
  organizationId: string,
  name: string,
  afterJobId: string,
  match: (payload: unknown) => boolean,
): Effect.Effect<boolean, unknown> {
  return Effect.gen(function* () {
    const current = yield* db.unsafe<{ readonly rowid: unknown }>(
      `SELECT rowid FROM sync_jobs WHERE id = ? AND organization_id = ? LIMIT 1`,
      [afterJobId, organizationId],
    );
    if (!current[0]) {
      return false;
    }
    const later = yield* db.unsafe<{ readonly payload: unknown }>(
      `SELECT payload FROM sync_jobs WHERE organization_id = ? AND name = ? AND rowid > ?`,
      [organizationId, name, Database.asNumber(current[0].rowid)],
    );
    return later.some((row) => match(Database.fromJson(row.payload, null)));
  });
}
