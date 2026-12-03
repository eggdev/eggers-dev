import { monthOf, monthlyModelBudgetUsd } from '@repo/model/contract/budget';
import { claudePrices, workersAiPrices } from '@repo/model/service/model';
import type { Model, ModelUsage } from '@repo/model/service/model';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Clock, Context, Effect, Stream } from 'effect';

/**
 * What the model has cost in each month, so the monthly budget holds while
 * the Durable Object sleeps. `apps/api/src/space.ts` keeps it in the
 * object's storage; a test keeps it in memory.
 */
export type SpendStore = {
  /** The US dollars spent in a month, `YYYY-MM`. */
  readonly spent: (month: string) => Effect.Effect<number>;
  /** Adds the cost of one call to a month. */
  readonly add: (month: string, usd: number) => Effect.Effect<void>;
};

export class ModelSpend extends Context.Service<ModelSpend, SpendStore>()('model/ModelSpend') {}

/** A spend store in memory, for a test or a run that keeps nothing. */
export function memorySpend(): SpendStore {
  const months = new Map<string, number>();
  return {
    spent: (month) => Effect.sync(() => months.get(month) ?? 0),
    add: (month, usd) =>
      Effect.sync(() => {
        months.set(month, (months.get(month) ?? 0) + usd);
      }),
  };
}

const perMillion = (tokens: number, price: number) => (tokens * price) / 1_000_000;

/**
 * The cost of one Workers AI call: its neurons when the answer names them,
 * since Workers AI bills those, or else its tokens at the model's prices.
 */
export function workersAiCostOf(usage: ModelUsage, neurons?: number): number {
  if (neurons !== undefined && neurons > 0) {
    return (neurons * workersAiPrices.perThousandNeurons) / 1000;
  }
  return (
    perMillion(usage.inputTokens, workersAiPrices.perMillionInput) +
    perMillion(usage.cacheReadTokens, workersAiPrices.perMillionCachedInput) +
    perMillion(usage.outputTokens, workersAiPrices.perMillionOutput)
  );
}

/** The cost of one Claude call, from its tokens. */
export const claudeCostOf = (usage: ModelUsage) =>
  perMillion(usage.inputTokens, claudePrices.perMillionInput) +
  perMillion(usage.cacheReadTokens, claudePrices.perMillionCacheRead) +
  perMillion(usage.cacheWriteTokens, claudePrices.perMillionCacheWrite) +
  perMillion(usage.outputTokens, claudePrices.perMillionOutput);

const thisMonth = Clock.currentTimeMillis.pipe(Effect.map((millis) => monthOf(new Date(millis))));

/** Adds the cost of one call to the month's spend. */
export type RecordCost = (usd: number) => Effect.Effect<void>;

/** Adds the cost of one call to the month it ended in. A cost of 0 writes nothing. */
export const recorderOf =
  (store: SpendStore): RecordCost =>
  (usd) =>
    usd > 0 ? thisMonth.pipe(Effect.flatMap((month) => store.add(month, usd))) : Effect.void;

/** The spend of the month so far, which `GET /studio/chat/spend` shows the owner. */
export const spentThisMonth = (store: SpendStore) => thisMonth.pipe(Effect.flatMap(store.spent));

/**
 * Fails with `over-budget` when this month's spend has reached the budget,
 * and calls nothing. Calls that run at once each pass this check before any
 * of them records its cost, so the month may end a few cents over.
 */
const withinBudget = (store: SpendStore) =>
  Effect.gen(function* () {
    const spent = yield* spentThisMonth(store);
    if (spent >= monthlyModelBudgetUsd) {
      return yield* new ModelFailed({
        problem: 'over-budget',
        detail: `This month's spend of ${spent.toFixed(2)} US dollars reached the budget.`,
      });
    }
  });

/**
 * The model behind the monthly budget: each call of a connected model checks
 * the spend first, and refuses with `over-budget`, calling nothing, once the
 * month has spent the budget. Each provider records the cost of its calls.
 */
export function budgeted(model: Model['Service'], store: SpendStore): Model['Service'] {
  if (!model.connected) {
    return model;
  }
  const check = withinBudget(store);
  return {
    connected: true,
    ask: (request) => Effect.andThen(check, model.ask(request)),
    chat: (request) => Stream.unwrap(Effect.as(check, model.chat(request))),
  };
}
