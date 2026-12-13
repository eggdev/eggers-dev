import type { BoardReadBudget } from '@repo/jobs/repo/board-summaries';
import type { DecisionModel, DecisionQuestion } from '@repo/model/service/decision-model';
import { Clock, Effect } from 'effect';

/**
 * Adaptive deadline and batch-headroom helpers for Laya triage loops so shared
 * alarm invocations never overshoot their run deadline across boards, orgs, or clock skew.
 */

export const defaultScreenBudgetMs = 90_000;
const defaultBatchReserveMs = 30_000;

export type RunBudget = {
  readonly startMs: number;
  readonly startMonoMs: number;
  readonly deadlineMs: number;
  maxBatchMs: number;
  floorMs: number;
};

export type ScreenOptions = {
  readonly maxDurationMs?: number;
  readonly budget?: RunBudget;
  readonly onBudgetExceeded?: 'defer' | 'keep';
};

const monotonicMillis = Clock.monotonicTimeNanos.pipe(Effect.map((ns) => Number(ns / 1_000_000n)));

export function startRunBudget(maxDurationMs: number): Effect.Effect<RunBudget> {
  return Effect.gen(function* () {
    const startMs = yield* Clock.currentTimeMillis;
    const startMonoMs = yield* monotonicMillis;
    return {
      startMs,
      startMonoMs,
      deadlineMs: startMs + maxDurationMs,
      maxBatchMs: 0,
      floorMs: startMs,
    };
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

function advanceBudgetFloor(budget: RunBudget, baseMs: number, elapsedMs: number): void {
  if (elapsedMs > 0) {
    budget.floorMs = Math.max(budget.floorMs, baseMs + elapsedMs);
  }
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
  };
}

export function timedDecideBatch(
  decision: DecisionModel['Service'],
  states: ReadonlyArray<Readonly<Record<string, string>>>,
  questions: Readonly<Record<string, DecisionQuestion>>,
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
