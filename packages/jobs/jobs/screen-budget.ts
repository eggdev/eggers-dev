import type { DecisionModel, DecisionQuestion } from '@repo/model/service/decision-model';
import { Clock, Effect } from 'effect';

/**
 * Adaptive deadline and batch-headroom helpers for Laya triage loops so shared
 * alarm invocations never overshoot their run deadline across boards or orgs.
 */

export const defaultScreenBudgetMs = 90_000;
const defaultBatchReserveMs = 30_000;

export type RunBudget = {
  readonly startMs: number;
  readonly deadlineMs: number;
  maxBatchMs: number;
};

export type ScreenOptions = {
  readonly maxDurationMs?: number;
  readonly budget?: RunBudget;
  readonly onBudgetExceeded?: 'defer' | 'keep';
};

export function createRunBudget(startMs: number, maxDurationMs: number): RunBudget {
  return { startMs, deadlineMs: startMs + maxDurationMs, maxBatchMs: 0 };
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

/** Milliseconds this run can wait for a gate and still fit within `budget` plus `extraMs`, or `< 0` when exhausted. */
export function runBudgetWaitMillis(nowMs: number, budget: RunBudget, extraMs = 0): number {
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

export function timedDecideBatch(
  decision: DecisionModel['Service'],
  states: ReadonlyArray<Readonly<Record<string, string>>>,
  questions: Readonly<Record<string, DecisionQuestion>>,
  maxLen: number,
  budget: RunBudget | undefined,
) {
  return Effect.gen(function* () {
    const start = yield* Clock.currentTimeMillis;
    const batch = yield* decision.decideBatch({ states, questions, maxLen }).pipe(Effect.result);
    const durationMs = (yield* Clock.currentTimeMillis) - start;
    recordBatchDuration(budget, durationMs);
    return { batch, durationMs };
  });
}
