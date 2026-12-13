import { workplaces } from '@repo/jobs/contract/applications';
import { boardSummaryRecord } from '@repo/jobs/contract/board-summaries';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import { jobsBoardSummaries } from '@repo/jobs/repo/schema';
import type { BoardSummaryRow } from '@repo/jobs/repo/schema';
import { upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { lte } from 'drizzle-orm';
import { Clock, Duration, Effect } from 'effect';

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
const leverGatesByDb = new WeakMap<object, LeverGate>();

type WaitBudgetFn = (nowMs: number, extraMs: number) => number;

type GateWaiter = {
  readonly waitBudgetMs?: WaitBudgetFn;
  settled: boolean;
  resolve: ((granted: boolean) => void) | undefined;
};

type LeverGate = {
  busy: boolean;
  readonly waiters: Set<GateWaiter>;
};

function markLeverRequest(db: DrizzleDatabase, nowMs: number): void {
  lastLeverByDb.set(db, nowMs);
}

function leverGateFor(db: DrizzleDatabase): LeverGate {
  let gate = leverGatesByDb.get(db);
  if (!gate) {
    gate = { busy: false, waiters: new Set() };
    leverGatesByDb.set(db, gate);
  }
  return gate;
}

function leverCooldownMillis(db: DrizzleDatabase, nowMs: number): number {
  const prev = lastLeverByDb.get(db);
  if (prev === undefined) {
    return 0;
  }
  if (nowMs < prev) {
    return leverIntervalMs;
  }
  return Math.max(0, leverIntervalMs - (nowMs - prev));
}

function settleWaiter(gate: LeverGate, waiter: GateWaiter, granted: boolean): boolean {
  if (waiter.settled) {
    return false;
  }
  waiter.settled = true;
  gate.waiters.delete(waiter);
  const { resolve } = waiter;
  waiter.resolve = undefined;
  resolve?.(granted);
  return true;
}

function evictExpiredWaiters(gate: LeverGate, nowMs: number): void {
  for (const waiter of gate.waiters) {
    if (!waiter.waitBudgetMs) {
      continue;
    }
    const headroomMs = waiter.waitBudgetMs(nowMs, leverIntervalMs);
    if (headroomMs < 0 || (gate.busy && headroomMs <= 0)) {
      settleWaiter(gate, waiter, false);
    }
  }
}

function releaseGate(db: DrizzleDatabase, gate: LeverGate, nowMs: number): void {
  const nextExtraMs = leverCooldownMillis(db, nowMs) > 0 ? leverIntervalMs : 0;
  for (const waiter of gate.waiters) {
    if (waiter.waitBudgetMs && waiter.waitBudgetMs(nowMs, nextExtraMs) < 0) {
      settleWaiter(gate, waiter, false);
      continue;
    }
    if (settleWaiter(gate, waiter, true)) {
      gate.busy = true;
      evictExpiredWaiters(gate, nowMs);
      return;
    }
  }
  gate.busy = false;
}

function stampLever(db: DrizzleDatabase, evict = false): Effect.Effect<void> {
  return Clock.currentTimeMillis.pipe(
    Effect.tap((nowMs) =>
      Effect.sync(() => {
        markLeverRequest(db, nowMs);
        if (evict) {
          evictExpiredWaiters(leverGateFor(db), nowMs);
        }
      }),
    ),
    Effect.asVoid,
  );
}

/** Milliseconds remaining before the next Lever request on this database, if busy or within 1 s. */
export function leverWaitMillis(db: DrizzleDatabase, nowMs: number): number {
  return leverGateFor(db).busy ? leverIntervalMs : leverCooldownMillis(db, nowMs);
}

function expireGateWait(waitBudgetMs: WaitBudgetFn): Effect.Effect<boolean> {
  return Effect.gen(function* () {
    while (true) {
      const nowMs = yield* Clock.currentTimeMillis;
      const remainingMs = waitBudgetMs(nowMs, leverIntervalMs);
      if (remainingMs <= 0) {
        return false;
      }
      if (!Number.isFinite(remainingMs)) {
        return yield* Effect.never;
      }
      // Avoid 1000 ms sleeps that manual cadence test clocks intercept as Lever cooldowns.
      const sleepMs = remainingMs === leverIntervalMs ? remainingMs + 1 : remainingMs;
      yield* Effect.sleep(Duration.millis(sleepMs));
      const afterMs = yield* Clock.currentTimeMillis;
      if (afterMs <= nowMs) {
        return yield* Effect.never;
      }
    }
  });
}

function waitForGate(
  gate: LeverGate,
  waitBudgetMs: WaitBudgetFn | undefined,
  onAcquire: () => void,
): Effect.Effect<boolean> {
  const wait = Effect.callback<boolean>((resume) => {
    if (!gate.busy) {
      gate.busy = true;
      onAcquire();
      resume(Effect.succeed(true));
      return;
    }
    const waiter: GateWaiter = {
      waitBudgetMs,
      settled: false,
      resolve: (granted) => {
        if (granted) {
          onAcquire();
        }
        resume(Effect.succeed(granted));
      },
    };
    gate.waiters.add(waiter);
    return Effect.sync(() => {
      if (!waiter.settled) {
        waiter.settled = true;
        gate.waiters.delete(waiter);
      }
    });
  });
  return waitBudgetMs ? Effect.raceFirst(wait, expireGateWait(waitBudgetMs)) : wait;
}

function withLeverGate<A, E, R>(
  db: DrizzleDatabase,
  waitBudgetMs: WaitBudgetFn | undefined,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<
  { readonly deferred: true } | { readonly deferred: false; readonly value: A },
  E,
  R
> {
  const gate = leverGateFor(db);
  const stampStart = stampLever(db, true);
  const stampEnd = stampLever(db, false);
  return Effect.uninterruptibleMask((restore) => {
    let acquired = false;
    const releaseIfHeld = Clock.currentTimeMillis.pipe(
      Effect.tap((nowMs) =>
        Effect.sync(() => {
          if (acquired) {
            acquired = false;
            releaseGate(db, gate, nowMs);
          }
        }),
      ),
      Effect.asVoid,
    );
    return Effect.gen(function* () {
      if (waitBudgetMs) {
        const startNow = yield* Clock.currentTimeMillis;
        const preExtraMs = leverWaitMillis(db, startNow) > 0 ? leverIntervalMs : 0;
        const headroomMs = waitBudgetMs(startNow, preExtraMs);
        if (headroomMs < 0 || (gate.busy && headroomMs <= 0)) {
          return { deferred: true } as const;
        }
      }
      if (gate.busy) {
        const granted = yield* restore(
          waitForGate(gate, waitBudgetMs, () => {
            acquired = true;
          }),
        );
        if (!granted) {
          return { deferred: true } as const;
        }
      } else {
        gate.busy = true;
        acquired = true;
      }
      const heldNow = yield* Clock.currentTimeMillis;
      const cooldownMs = leverCooldownMillis(db, heldNow) > 0 ? leverIntervalMs : 0;
      if (waitBudgetMs && waitBudgetMs(heldNow, cooldownMs) < 0) {
        return { deferred: true } as const;
      }
      if (cooldownMs > 0) {
        yield* restore(Effect.sleep('1 second'));
        if (waitBudgetMs && waitBudgetMs(yield* Clock.currentTimeMillis, 0) < 0) {
          return { deferred: true } as const;
        }
      }
      const value = yield* stampStart.pipe(
        Effect.andThen(restore(effect)),
        Effect.ensuring(stampEnd),
      );
      return { deferred: false, value } as const;
    }).pipe(Effect.ensuring(releaseIfHeld));
  });
}

/** Serializes Lever reads per database with a 1 s cadence while bounding gate wait by `waitBudgetMs`. */
export function pacedBoardReadIfBudget<A, E, R>(
  db: DrizzleDatabase,
  provider: string,
  waitBudgetMs: WaitBudgetFn,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<
  { readonly deferred: true } | { readonly deferred: false; readonly value: A },
  E,
  R
> {
  if (provider !== 'lever') {
    return Effect.gen(function* () {
      if (waitBudgetMs(yield* Clock.currentTimeMillis, 0) < 0) {
        return { deferred: true } as const;
      }
      return { deferred: false, value: yield* effect } as const;
    });
  }
  return withLeverGate(db, waitBudgetMs, effect);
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
  return withLeverGate(db, undefined, effect).pipe(
    Effect.flatMap((result) =>
      result.deferred
        ? Effect.die(new Error('Unbudgeted Lever read deferred'))
        : Effect.succeed(result.value),
    ),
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
