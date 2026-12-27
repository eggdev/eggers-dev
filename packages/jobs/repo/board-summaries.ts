import * as Applications from '@repo/jobs/contract/applications';
import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import * as Rows from '@repo/jobs/repo/rows-boards';
import type { BoardSummaryRow } from '@repo/jobs/repo/rows-boards';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import type * as SyncDb from '@repo/sync/service/database';
import { Clock, Duration, Effect } from 'effect';

const iso = (date: Date | null) => (date ? date.toISOString() : '');
const dateOf = (value: string) => {
  if (!value) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed) : null;
};

export function boardSummaryToRecord(row: BoardSummaryRow): BoardSummary {
  return {
    id: row.id,
    boardUrl: row.boardUrl,
    totalOpenings: row.totalOpenings,
    sweOpenings: row.sweOpenings,
    newestPostedAt: iso(row.newestPostedAt),
    newestSweAt: iso(row.newestSweAt),
    workplaces: row.workplaces.filter((value) => Applications.workplaces.includes(value)),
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
  Change.upsertChange(BoardSummaries.boardSummaryRecord, boardSummaryToRecord(row), {
    organizationId: row.organizationId,
  });

const lastReadByDb = new WeakMap<object, number>();

/** Allocates a monotonic read-start timestamp per database instance before network I/O. */
export function nextBoardReadMillis(db: SyncDb.SqlDatabase): Effect.Effect<number> {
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

/** Run-budget hooks passed into `pacedBoardReadIfBudget`, reading both wall and monotonic clocks. */
export type BoardReadBudget = {
  readonly headroomMs: (wallMs: number, monoMs: number, extraMs: number) => number;
  readonly syncMs: (wallMs: number, monoMs: number) => number;
  readonly recordElapsed: (startMs: number, elapsedMs: number) => void;
  readonly awaitGateDeadline: Effect.Effect<void>;
};

type GateWaiter = {
  readonly budget: BoardReadBudget | undefined;
  settled: boolean;
  resolve: ((granted: boolean) => void) | undefined;
};

type LeverGate = {
  busy: boolean;
  readonly waiters: Set<GateWaiter>;
};

const readClockMillis = Effect.gen(function* () {
  const wallMs = yield* Clock.currentTimeMillis;
  const monoMs = Number((yield* Clock.monotonicTimeNanos) / 1_000_000n);
  return { wallMs, monoMs };
});

function markLeverRequest(db: SyncDb.SqlDatabase, nowMs: number): void {
  lastLeverByDb.set(db, nowMs);
}

function leverGateFor(db: SyncDb.SqlDatabase): LeverGate {
  let gate = leverGatesByDb.get(db);
  if (!gate) {
    gate = { busy: false, waiters: new Set() };
    leverGatesByDb.set(db, gate);
  }
  return gate;
}

function leverCooldownMillis(db: SyncDb.SqlDatabase, nowMs: number): number {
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

function evictExpiredWaiters(gate: LeverGate, wallMs: number, monoMs: number): void {
  for (const waiter of gate.waiters) {
    if (!waiter.budget) {
      continue;
    }
    const headroomMs = waiter.budget.headroomMs(wallMs, monoMs, leverIntervalMs);
    if (headroomMs < 0 || (gate.busy && headroomMs <= 0)) {
      settleWaiter(gate, waiter, false);
    }
  }
}

function releaseGate(
  db: SyncDb.SqlDatabase,
  gate: LeverGate,
  wallMs: number,
  monoMs: number,
): void {
  const nextExtraMs = leverCooldownMillis(db, wallMs) > 0 ? leverIntervalMs : 0;
  for (const waiter of gate.waiters) {
    if (waiter.budget && waiter.budget.headroomMs(wallMs, monoMs, nextExtraMs) < 0) {
      settleWaiter(gate, waiter, false);
      continue;
    }
    if (settleWaiter(gate, waiter, true)) {
      gate.busy = true;
      evictExpiredWaiters(gate, wallMs, monoMs);
      return;
    }
  }
  gate.busy = false;
}

function stampLever(db: SyncDb.SqlDatabase, evict = false): Effect.Effect<void> {
  return readClockMillis.pipe(
    Effect.tap(({ wallMs, monoMs }) =>
      Effect.sync(() => {
        markLeverRequest(db, wallMs);
        if (evict) {
          evictExpiredWaiters(leverGateFor(db), wallMs, monoMs);
        }
      }),
    ),
    Effect.asVoid,
  );
}

/** Milliseconds remaining before the next Lever request on this database, if busy or within 1 s. */
export function leverWaitMillis(db: SyncDb.SqlDatabase, nowMs: number): number {
  return leverGateFor(db).busy ? leverIntervalMs : leverCooldownMillis(db, nowMs);
}

function expireGateWait(budget: BoardReadBudget): Effect.Effect<boolean> {
  return Effect.gen(function* () {
    const { wallMs, monoMs } = yield* readClockMillis;
    const startMs = budget.syncMs(wallMs, monoMs);
    const remainingMs = budget.headroomMs(wallMs, monoMs, leverIntervalMs);
    if (remainingMs <= 0) {
      return false;
    }
    const runExpired = budget.awaitGateDeadline.pipe(Effect.as(false));
    if (!Number.isFinite(remainingMs)) {
      return yield* runExpired;
    }
    // Avoid 1000 ms sleeps that manual cadence test clocks intercept as Lever cooldowns.
    const sleepMs = remainingMs === leverIntervalMs ? remainingMs + 1 : remainingMs;
    const localExpired = Effect.sleep(Duration.millis(sleepMs)).pipe(
      Effect.andThen(Effect.sync(() => budget.recordElapsed(startMs, sleepMs))),
      Effect.as(false),
    );
    return yield* Effect.raceFirst(localExpired, runExpired);
  });
}

function waitForGate(
  gate: LeverGate,
  budget: BoardReadBudget | undefined,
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
      budget,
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
  return budget ? Effect.raceFirst(wait, expireGateWait(budget)) : wait;
}

function withLeverGate<A, E, R>(
  db: SyncDb.SqlDatabase,
  budget: BoardReadBudget | undefined,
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
    const releaseIfHeld = readClockMillis.pipe(
      Effect.tap(({ wallMs, monoMs }) =>
        Effect.sync(() => {
          if (acquired) {
            acquired = false;
            releaseGate(db, gate, wallMs, monoMs);
          }
        }),
      ),
      Effect.asVoid,
    );
    return Effect.gen(function* () {
      if (budget) {
        const startNow = yield* readClockMillis;
        const preExtraMs = leverWaitMillis(db, startNow.wallMs) > 0 ? leverIntervalMs : 0;
        const headroomMs = budget.headroomMs(startNow.wallMs, startNow.monoMs, preExtraMs);
        if (headroomMs < 0 || (gate.busy && headroomMs <= 0)) {
          return { deferred: true } as const;
        }
      }
      if (gate.busy) {
        const granted = yield* restore(
          waitForGate(gate, budget, () => {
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
      const heldNow = yield* readClockMillis;
      const cooldownMs = leverCooldownMillis(db, heldNow.wallMs) > 0 ? leverIntervalMs : 0;
      if (budget && budget.headroomMs(heldNow.wallMs, heldNow.monoMs, cooldownMs) < 0) {
        return { deferred: true } as const;
      }
      if (cooldownMs > 0) {
        const sleepStartMs = budget?.syncMs(heldNow.wallMs, heldNow.monoMs) ?? 0;
        yield* restore(Effect.sleep('1 second'));
        budget?.recordElapsed(sleepStartMs, leverIntervalMs);
        if (budget) {
          const afterSleep = yield* readClockMillis;
          if (budget.headroomMs(afterSleep.wallMs, afterSleep.monoMs, 0) < 0) {
            return { deferred: true } as const;
          }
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

/** Serializes Lever reads per database with a 1 s cadence while bounding gate wait by `budget`. */
export function pacedBoardReadIfBudget<A, E, R>(
  db: SyncDb.SqlDatabase,
  provider: string,
  budget: BoardReadBudget,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<
  { readonly deferred: true } | { readonly deferred: false; readonly value: A },
  E,
  R
> {
  if (provider !== 'lever') {
    return Effect.gen(function* () {
      const { wallMs, monoMs } = yield* readClockMillis;
      if (budget.headroomMs(wallMs, monoMs, 0) < 0) {
        return { deferred: true } as const;
      }
      return { deferred: false, value: yield* effect } as const;
    });
  }
  return withLeverGate(db, budget, effect);
}

/** Runs a board read directly for non-Lever providers or behind the per-DB 1 s Lever gate. */
export function pacedBoardRead<A, E, R>(
  db: SyncDb.SqlDatabase,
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
export function saveBoardSummary(db: SyncDb.SqlDatabase, row: BoardSummaryRow) {
  return Sql.upsert(
    db,
    'jobs_board_summaries',
    Rows.decodeBoardSummaryRow,
    Rows.encodeBoardSummaryRow(row),
    [],
    'WHERE jobs_board_summaries.checked_at <= excluded.checked_at',
  ).pipe(Effect.map((rows) => rows[0] ?? null));
}

export function readBoardSummaries(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeBoardSummaryRow,
    'SELECT * FROM jobs_board_summaries WHERE organization_id = ?',
    [organizationId],
  );
}

/** Runs `work` on each board item: Lever serially via the shared cadence, others 3 at once. */
export function politely<T extends { readonly board: { readonly provider: string } }, A, E, R>(
  items: ReadonlyArray<T>,
  work: (item: T) => Effect.Effect<A, E, R>,
) {
  const lever = items.filter((item) => item.board.provider === 'lever');
  const others = items.filter((item) => item.board.provider !== 'lever');
  return Effect.all(
    [
      Effect.forEach(lever, (item) => work(item), { concurrency: 1 }),
      Effect.forEach(others, (item) => work(item), { concurrency: 3 }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.map(([a, b]) => [...a, ...b]));
}
