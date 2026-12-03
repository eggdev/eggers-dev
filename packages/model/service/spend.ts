import { monthOf, monthlyModelBudgetUsd } from '@repo/model/contract/budget';
import { claudePrices, workersAiPrices } from '@repo/model/service/model';
import type { Model, ModelChatRequest, ModelRequest, ModelUsage } from '@repo/model/service/model';
import type { Charge, Provider } from '@repo/model/service/provider';
import type { LedgerFailed } from '@repo/model/types/ledger-failed';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Clock, Context, Effect, Stream } from 'effect';

/**
 * The monthly budget of the model, as a hard cap. Before a call runs, the
 * ledger holds its worst case: every prompt character as a token at the
 * provider's dearest input price, and `maxTokens` output tokens. A call that
 * would take the month's spent and held dollars past the budget is refused,
 * and nothing is called. When the call ends, its hold settles to what it
 * cost, in the month it was admitted. A call whose whole cost is not known,
 * because its usage is missing or unreadable, its stream ended early, or the
 * settle failed, stays charged at its hold, which no bill can pass.
 */

/**
 * The ledger of the model's spend in each month, `YYYY-MM`.
 * `apps/api/src/space.ts` keeps it in the Durable Object's storage, each
 * change in one transaction; a test keeps it in memory.
 */
export type SpendLedger = {
  /** The dollars spent and held in a month. */
  readonly spent: (month: string) => Effect.Effect<number, LedgerFailed>;
  /**
   * Holds `usd` in a month when the month's spent and held dollars and `usd`
   * stay within `limit`, in one transaction. False when they would not.
   */
  readonly reserve: (
    month: string,
    usd: number,
    limit: number,
  ) => Effect.Effect<boolean, LedgerFailed>;
  /** Releases a hold of `held` dollars and adds what the call cost, in one transaction. */
  readonly settle: (month: string, held: number, usd: number) => Effect.Effect<void, LedgerFailed>;
};

export class ModelSpend extends Context.Service<ModelSpend, SpendLedger>()('model/ModelSpend') {}

/** One month of the ledger: the dollars that settled calls cost, and the dollars held by open ones. */
export type MonthSpend = { readonly spent: number; readonly held: number };

const none: MonthSpend = { spent: 0, held: 0 };

/**
 * The ledger's rules over any store of months, so the Durable Object and a
 * test apply the same ones. `change` reads one month and writes it back in
 * one transaction.
 */
export function ledgerOf(
  read: (month: string) => Effect.Effect<MonthSpend | undefined, LedgerFailed>,
  change: <A>(
    month: string,
    update: (current: MonthSpend) => { readonly next: MonthSpend | undefined; readonly result: A },
  ) => Effect.Effect<A, LedgerFailed>,
): SpendLedger {
  return {
    spent: (month) =>
      read(month).pipe(Effect.map((current = none) => current.spent + current.held)),
    reserve: (month, usd, limit) =>
      change(month, (current) =>
        current.spent + current.held + usd > limit
          ? { next: undefined, result: false }
          : { next: { ...current, held: current.held + usd }, result: true },
      ),
    settle: (month, held, usd) =>
      change(month, (current) => ({
        next: { spent: current.spent + usd, held: Math.max(0, current.held - held) },
        result: undefined,
      })),
  };
}

/** A ledger in memory, for a test or a run that keeps nothing. */
export function memorySpend(): SpendLedger & { readonly months: Map<string, MonthSpend> } {
  const months = new Map<string, MonthSpend>();
  const ledger = ledgerOf(
    (month) => Effect.sync(() => months.get(month)),
    (month, update) =>
      Effect.sync(() => {
        const { next, result } = update(months.get(month) ?? none);
        if (next) {
          months.set(month, next);
        }
        return result;
      }),
  );
  return { ...ledger, months };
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

/** The cost of one Claude call, from its tokens, at the dearer prices of a long prompt. */
export const claudeCostOf = (usage: ModelUsage) =>
  perMillion(usage.inputTokens, claudePrices.perMillionInput) +
  perMillion(usage.cacheReadTokens, claudePrices.perMillionCacheRead) +
  perMillion(usage.cacheWriteTokens, claudePrices.perMillionCacheWrite) +
  perMillion(usage.outputTokens, claudePrices.perMillionOutput);

/** The prices that a provider's hold uses: its dearest input price, and its output price. */
export type HoldPrices = { readonly perMillionInput: number; readonly perMillionOutput: number };

/** The hold prices of Workers AI: an uncached input token, and an output token. */
export const workersAiHold: HoldPrices = {
  perMillionInput: workersAiPrices.perMillionInput,
  perMillionOutput: workersAiPrices.perMillionOutput,
};

/** The hold prices of Claude: a cache write, its dearest input token, and an output token. */
export const claudeHold: HoldPrices = {
  perMillionInput: claudePrices.perMillionCacheWrite,
  perMillionOutput: claudePrices.perMillionOutput,
};

/** No tokenizer makes fewer than 3 characters a token of the prompts here, so this errs high. */
const charactersPerToken = 3;

/** The worst case of one call: each 3 characters of its prompt an input token, and `maxTokens` out. */
export function holdOf(prices: HoldPrices, prompt: ReadonlyArray<string>, maxTokens: number) {
  const characters = prompt.reduce((sum, text) => sum + text.length, 0);
  return (
    perMillion(Math.ceil(characters / charactersPerToken), prices.perMillionInput) +
    perMillion(maxTokens, prices.perMillionOutput)
  );
}

const promptOfAsk = (request: ModelRequest<unknown>) => [
  request.instructions,
  request.context,
  request.question,
  JSON.stringify(request.schema),
];

const promptOfChat = (request: ModelChatRequest) => [
  request.instructions,
  request.context,
  ...request.turns.flatMap((turn) => [turn.said, turn.answer]),
  request.said,
];

const thisMonth = Clock.currentTimeMillis.pipe(Effect.map((millis) => monthOf(new Date(millis))));

/** The spend of the month so far, settled and held, which `GET /studio/chat/spend` shows the owner. */
export const spentThisMonth = (ledger: SpendLedger) => thisMonth.pipe(Effect.flatMap(ledger.spent));

const overBudget = new ModelFailed({
  problem: 'over-budget',
  detail: "The call's worst case would pass this month's budget.",
});

/**
 * Holds the worst case of one call in this month, or refuses it. A ledger
 * that cannot be read admits nothing.
 */
const admit = (ledger: SpendLedger, usd: number) =>
  Effect.gen(function* () {
    const month = yield* thisMonth;
    const admitted = yield* ledger
      .reserve(month, usd, monthlyModelBudgetUsd)
      .pipe(
        Effect.catchTag('LedgerFailed', () =>
          Effect.fail(new ModelFailed({ problem: 'busy', detail: 'The spend ledger failed.' })),
        ),
      );
    if (!admitted) {
      return yield* overBudget;
    }
    return month;
  });

/** What one admitted call has charged so far, if anything. */
type Bill = { usd: number | undefined };

/**
 * Settles a hold in the month the call was admitted: to what the call cost,
 * or, when it never charged, to the hold itself. A settle that fails leaves
 * the hold in place, so the month still counts it.
 */
const settle = (ledger: SpendLedger, month: string, held: number, bill: Bill) =>
  Effect.suspend(() => ledger.settle(month, held, bill.usd ?? held)).pipe(
    Effect.catchTag('LedgerFailed', ({ detail }) =>
      Effect.logWarning('A model hold did not settle, so it stays held', { month, held, detail }),
    ),
  );

/** The charge of a provider that is not connected, which calls nothing. */
const noCharge: Charge = () => Effect.void;

const billOf = () => {
  const bill: Bill = { usd: undefined };
  const charge: Charge = (usd) =>
    Effect.sync(() => {
      bill.usd = (bill.usd ?? 0) + usd;
    });
  return { bill, charge };
};

/**
 * The model behind the monthly budget. Each call of a connected provider
 * first holds its worst case, and is refused as `over-budget`, calling
 * nothing, when that would pass the budget. It settles when it ends, however
 * it ends.
 */
export function budgeted(provider: Provider, ledger: SpendLedger): Model['Service'] {
  if (!provider.connected) {
    return {
      connected: false,
      ask: (request) => provider.ask(request, noCharge),
      chat: (request) => provider.chat(request, noCharge),
    };
  }
  return {
    connected: true,
    ask: (request) =>
      Effect.gen(function* () {
        const held = holdOf(provider.hold, promptOfAsk(request), request.maxTokens);
        const month = yield* admit(ledger, held);
        const { bill, charge } = billOf();
        return yield* provider
          .ask(request, charge)
          .pipe(Effect.ensuring(settle(ledger, month, held, bill)));
      }),
    chat: (request) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const held = holdOf(provider.hold, promptOfChat(request), request.maxTokens);
          const month = yield* admit(ledger, held);
          const { bill, charge } = billOf();
          return provider
            .chat(request, charge)
            .pipe(Stream.ensuring(settle(ledger, month, held, bill)));
        }),
      ),
  };
}
