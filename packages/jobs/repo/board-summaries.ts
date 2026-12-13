import { workplaces } from '@repo/jobs/contract/applications';
import { boardSummaryRecord } from '@repo/jobs/contract/board-summaries';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import { jobsBoardSummaries } from '@repo/jobs/repo/schema';
import type { BoardSummaryRow } from '@repo/jobs/repo/schema';
import { upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { lte } from 'drizzle-orm';
import { Clock, Effect, Semaphore } from 'effect';

const iso = (date: Date | null) => (date ? date.toISOString() : '');
const dateOf = (value: string) => {
  if (!value) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed) : null;
};

function boardSummaryToRecord(row: BoardSummaryRow): BoardSummary {
  return {
    id: row.id,
    boardUrl: row.boardUrl,
    totalOpenings: row.totalOpenings,
    sweOpenings: row.sweOpenings,
    newestPostedAt: iso(row.newestPostedAt),
    newestSweAt: iso(row.newestSweAt),
    workplaces: row.workplaces.filter((value) => workplaces.includes(value)),
    paySummary: row.paySummary,
    checkedAt: row.checkedAt.toISOString(),
  };
}

export function boardSummaryToRow(record: BoardSummary, organizationId: string): BoardSummaryRow {
  return {
    id: record.id,
    organizationId,
    boardUrl: record.boardUrl,
    totalOpenings: record.totalOpenings,
    sweOpenings: record.sweOpenings,
    newestPostedAt: dateOf(record.newestPostedAt),
    newestSweAt: dateOf(record.newestSweAt),
    workplaces: record.workplaces,
    paySummary: record.paySummary,
    checkedAt: new Date(record.checkedAt),
  };
}

export const boardSummaryChange = (row: BoardSummaryRow) =>
  upsertChange(boardSummaryRecord, boardSummaryToRecord(row), {
    organizationId: row.organizationId,
  });

const lastReadByDb = new WeakMap<object, number>();

/** Allocates a monotonic read-start timestamp per database instance before network I/O. */
export function nextBoardReadMillis(db: DrizzleDatabase): Effect.Effect<number> {
  return Clock.currentTimeMillis.pipe(
    Effect.map((millis) => {
      const prev = lastReadByDb.get(db) ?? 0;
      const next = millis > prev ? millis : prev + 1;
      lastReadByDb.set(db, next);
      return next;
    }),
  );
}

const leverIntervalMs = 1000;
const lastLeverByDb = new WeakMap<object, number>();
const leverLocksByDb = new WeakMap<object, Semaphore.Semaphore>();

function markLeverRequest(db: DrizzleDatabase, nowMs: number): void {
  lastLeverByDb.set(db, nowMs);
}

function leverLockFor(db: DrizzleDatabase): Semaphore.Semaphore {
  let lock = leverLocksByDb.get(db);
  if (!lock) {
    lock = Semaphore.makeUnsafe(1);
    leverLocksByDb.set(db, lock);
  }
  return lock;
}

function stampLever(db: DrizzleDatabase): Effect.Effect<void> {
  return Clock.currentTimeMillis.pipe(
    Effect.tap((nowMs) => Effect.sync(() => markLeverRequest(db, nowMs))),
    Effect.asVoid,
  );
}

/** Milliseconds remaining before the next Lever request on this database, if one ran within 1 s. */
export function leverWaitMillis(db: DrizzleDatabase, nowMs: number): number {
  const prev = lastLeverByDb.get(db);
  if (prev === undefined) {
    return 0;
  }
  if (nowMs < prev) {
    return leverIntervalMs;
  }
  return Math.max(0, leverIntervalMs - (nowMs - prev));
}

/** Serializes Lever reads per database with a 1 s cadence while checking run budget before and after waiting. */
export function pacedBoardReadIfBudget<A, E, R>(
  db: DrizzleDatabase,
  provider: string,
  canRun: (nowMs: number, extraMs: number) => boolean,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<
  { readonly deferred: true } | { readonly deferred: false; readonly value: A },
  E,
  R
> {
  if (provider !== 'lever') {
    return Effect.gen(function* () {
      if (!canRun(yield* Clock.currentTimeMillis, 0)) {
        return { deferred: true } as const;
      }
      return { deferred: false, value: yield* effect } as const;
    });
  }
  const stamp = stampLever(db);
  return leverLockFor(db).withPermit(
    Effect.gen(function* () {
      const nowMs = yield* Clock.currentTimeMillis;
      const extraMs = leverWaitMillis(db, nowMs) > 0 ? leverIntervalMs : 0;
      if (!canRun(nowMs, extraMs)) {
        return { deferred: true } as const;
      }
      if (extraMs > 0) {
        yield* Effect.sleep('1 second');
        if (!canRun(yield* Clock.currentTimeMillis, 0)) {
          return { deferred: true } as const;
        }
      }
      const value = yield* stamp.pipe(Effect.andThen(effect), Effect.ensuring(stamp));
      return { deferred: false, value } as const;
    }),
  );
}

/** Runs a board read directly for non-Lever providers or behind the per-DB 1 s Lever gate. */
export function pacedBoardRead<A, E, R>(
  db: DrizzleDatabase,
  provider: string,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> {
  if (provider !== 'lever') {
    return effect;
  }
  const stamp = stampLever(db);
  return leverLockFor(db).withPermit(
    Effect.gen(function* () {
      if (leverWaitMillis(db, yield* Clock.currentTimeMillis) > 0) {
        yield* Effect.sleep('1 second');
      }
      return yield* stamp.pipe(Effect.andThen(effect), Effect.ensuring(stamp));
    }),
  );
}

/** Upserts the latest hiring summary for one board in this organization, ignoring stale writes. */
export function saveBoardSummary(db: DrizzleDatabase, row: BoardSummaryRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsBoardSummaries)
    .values(row)
    .onConflictDoUpdate({
      target: [jobsBoardSummaries.organizationId, jobsBoardSummaries.id],
      set: fields,
      setWhere: lte(jobsBoardSummaries.checkedAt, row.checkedAt),
    })
    .returning()
    .pipe(Effect.map((rows) => rows[0] ?? null));
}
