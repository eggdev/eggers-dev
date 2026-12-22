import type { BoardReadBudget } from '@repo/jobs/repo/board-summaries';
import type { DecisionModel, DecisionQuestion } from '@repo/model/service/decision-model';
import { Clock, Deferred, Duration, Effect, Fiber } from 'effect';

/**
 * Adaptive deadline and batch-headroom helpers for Laya triage loops so shared
 * alarm invocations never overshoot their run deadline across boards, orgs, or clock skew.
 */

export const defaultScreenBudgetMs = 90_000;
const defaultBatchReserveMs = 30_000;
const leverGapMs = 1000;

export type RunBudget = {
  readonly startMs: number;
  readonly startMonoMs: number;
  readonly deadlineMs: number;
  maxBatchMs: number;
  floorMs: number;
  readonly gateExpired: Deferred.Deferred<null>;
};

export type ScreenOptions = {
  readonly maxDurationMs?: number;
  readonly budget?: RunBudget;
  readonly onBudgetExceeded?: 'defer' | 'keep';
};

const monotonicMillis = Clock.monotonicTimeNanos.pipe(Effect.map((ns) => Number(ns / 1_000_000n)));

function advanceBudgetFloor(budget: RunBudget, baseMs: number, elapsedMs: number): void {
  if (elapsedMs > 0) {
    budget.floorMs = Math.max(budget.floorMs, baseMs + elapsedMs);
  }
}

function createRunBudget(maxDurationMs: number): Effect.Effect<RunBudget> {
  return Effect.gen(function* () {
    const startMs = yield* Clock.currentTimeMillis;
    const startMonoMs = yield* monotonicMillis;
    return {
      startMs,
      startMonoMs,
      deadlineMs: startMs + maxDurationMs,
      maxBatchMs: 0,
      floorMs: startMs,
      gateExpired: Deferred.makeUnsafe<null>(),
    };
  });
}

/** Runs `body` under a scoped `RunBudget` whose watchdog survives gate handoffs even on frozen clocks. */
export function withRunBudget<A, E, R>(
  maxDurationMs: number,
  body: (budget: RunBudget) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> {
  return Effect.gen(function* () {
    const budget = yield* createRunBudget(maxDurationMs);
    const gateOffsetMs = maxDurationMs - defaultBatchReserveMs - leverGapMs;
    const runOffsetMs = maxDurationMs - defaultBatchReserveMs + 1;
    if (gateOffsetMs <= 0) {
      return yield* body(budget);
    }
    let armed = false;
    const watchdog = yield* Effect.forkChild(
      Effect.gen(function* () {
        yield* Effect.sleep(Duration.millis(gateOffsetMs));
        if (!armed) {
          return;
        }
        advanceBudgetFloor(budget, budget.startMs, gateOffsetMs);
        yield* Deferred.succeed(budget.gateExpired, null);
        // Use 1001 ms (not 1000 ms) so manual cadence test clocks never intercept it as Lever cooldown.
        yield* Effect.sleep(Duration.millis(runOffsetMs - gateOffsetMs));
        advanceBudgetFloor(budget, budget.startMs, runOffsetMs);
      }),
    );
    yield* Effect.yieldNow;
    armed = true;
    return yield* body(budget).pipe(Effect.ensuring(Fiber.interrupt(watchdog)));
  });
}

function syncBudgetMs(wallMs: number, monoMs: number, budget: RunBudget): number {
  const monoEquivalent = budget.startMs + Math.max(0, monoMs - budget.startMonoMs);
  const next = Math.max(budget.floorMs, wallMs, monoEquivalent);
  budget.floorMs = next;
  return next;
}

export function currentBudgetMs(budget: RunBudget): Effect.Effect<number> {
  return Effect.gen(function* () {
    const wallMs = yield* Clock.currentTimeMillis;
    const monoMs = yield* monotonicMillis;
    return syncBudgetMs(wallMs, monoMs, budget);
  });
}

export function budgetClockMillis(budget: RunBudget | undefined): Effect.Effect<number> {
  return budget ? currentBudgetMs(budget) : Clock.currentTimeMillis;
}

function recordBatchDuration(budget: RunBudget | undefined, durationMs: number) {
  if (budget && durationMs > budget.maxBatchMs) {
    budget.maxBatchMs = durationMs;
  }
}

function reserveFor(nowMs: number, budget: RunBudget): number {
  if (budget.maxBatchMs > 0) {
    return budget.maxBatchMs;
  }
  return nowMs > budget.startMs ? defaultBatchReserveMs : 0;
}

export function canStartBatch(
  nowMs: number,
  localDeadline: number,
  budget: RunBudget | undefined,
  measuredLocalMs: number,
): boolean {
  const effectiveDeadline = Math.min(localDeadline, budget?.deadlineMs ?? Number.POSITIVE_INFINITY);
  if (nowMs >= effectiveDeadline) {
    return false;
  }
  const observedMs = Math.max(measuredLocalMs, budget?.maxBatchMs ?? 0);
  if (observedMs > 0) {
    return nowMs + observedMs <= effectiveDeadline;
  }
  if (budget && nowMs > budget.startMs) {
    return nowMs + defaultBatchReserveMs <= effectiveDeadline;
  }
  return true;
}

export function hasRunBudget(nowMs: number, budget: RunBudget, extraMs = 0): boolean {
  return (
    nowMs + extraMs < budget.deadlineMs &&
    nowMs + extraMs + reserveFor(nowMs, budget) <= budget.deadlineMs
  );
}

function runBudgetWaitMillis(nowMs: number, budget: RunBudget, extraMs = 0): number {
  if (!hasRunBudget(nowMs, budget, extraMs)) {
    return -1;
  }
  const waitReserve = budget.maxBatchMs > 0 ? budget.maxBatchMs : defaultBatchReserveMs;
  const latestStartMs = Math.min(
    budget.deadlineMs - extraMs - 1,
    budget.deadlineMs - extraMs - waitReserve,
  );
  return Math.max(0, latestStartMs - nowMs);
}

export function boardReadBudgetOf(budget: RunBudget): BoardReadBudget {
  return {
    headroomMs: (wallMs, monoMs, extraMs) =>
      runBudgetWaitMillis(syncBudgetMs(wallMs, monoMs, budget), budget, extraMs),
    syncMs: (wallMs, monoMs) => syncBudgetMs(wallMs, monoMs, budget),
    recordElapsed: (startMs, elapsedMs) => {
      advanceBudgetFloor(budget, startMs, elapsedMs);
    },
    awaitGateDeadline: Deferred.await(budget.gateExpired).pipe(Effect.asVoid),
  };
}

export function timedDecideBatch(
  decision: DecisionModel['Service'],
  states: ReadonlyArray<Readonly<globalThis.Record<string, string>>>,
  questions: Readonly<globalThis.Record<string, DecisionQuestion>>,
  maxLen: number,
  budget: RunBudget | undefined,
) {
  return Effect.gen(function* () {
    const startWall = yield* Clock.currentTimeMillis;
    const startMono = yield* monotonicMillis;
    const batch = yield* decision.decideBatch({ states, questions, maxLen }).pipe(Effect.result);
    const endWall = yield* Clock.currentTimeMillis;
    const endMono = yield* monotonicMillis;
    const durationMs = Math.max(0, endWall - startWall, endMono - startMono);
    if (budget) {
      syncBudgetMs(endWall, endMono, budget);
    }
    recordBatchDuration(budget, durationMs);
    return { batch, durationMs };
  });
}
