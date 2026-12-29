import * as Budget from '@repo/model/contract/budget';
import * as ModelService from '@repo/model/service/model';
import type { Model, ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import type { Charge, Provider } from '@repo/model/service/provider';
import { LedgerFailed } from '@repo/model/types/ledger-failed';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Clock, Context, Effect, Stream } from 'effect';

/**
 * The monthly budget of the model, as a hard cap. Before a call runs, the
 * ledger holds its worst case: every prompt character as a token, with a
 * framing allowance, at the provider's dearest input price, and `maxTokens`
 * output tokens. A call that
 * would take the month's spent and held dollars past the budget is refused,
 * and nothing is called. When the call ends, its hold settles to what it
 * cost, in the month it was admitted. A call whose whole cost is not known,
 * because its usage is missing or unreadable, its stream ended early, or the
 * settle failed, stays charged at its hold, which no bill can pass.
 */

/**
 * The ledger of the model's spend in each month, `YYYY-MM`.
 * `apps/api/src/spend-ledger.ts` keeps it in the Durable Object's storage,
 * each change in one transaction; a test keeps it in memory.
 */
export type SpendLedger = {
  /** A month as the ledger holds it. A malformed record fails. */
  readonly month: (month: string) => Effect.Effect<MonthSpend, LedgerFailed>;
  /**
   * Holds `usd` in a month when the month's spent and held dollars and `usd`
   * stay within `limit`, in one transaction. False when they would not, and
   * the month then records that it refused a call.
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

/**
 * One month of the ledger: the dollars that settled calls cost, the dollars
 * held by open ones, and whether the budget refused a call this month.
 */
type MonthSpend = {
  readonly spent: number;
  readonly held: number;
  readonly refused?: boolean;
};

const none: MonthSpend = { spent: 0, held: 0 };

/** A finite amount of at least 0. */
const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** A whole count of at least 0. */
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/**
 * A stored month, read strictly: a month with no record has spent nothing,
 * and a record that is not a month is undefined, so the ledger admits
 * nothing.
 */
function storedMonth(stored: unknown): MonthSpend | undefined {
  if (stored === undefined) {
    return none;
  }
  if (typeof stored !== 'object' || stored === null) {
    return undefined;
  }
  const spent: unknown = Reflect.get(stored, 'spent');
  const held: unknown = Reflect.get(stored, 'held');
  const refused: unknown = Reflect.get(stored, 'refused');
  if (
    !isAmount(spent) ||
    !isAmount(held) ||
    (refused !== undefined && typeof refused !== 'boolean')
  ) {
    return undefined;
  }
  return refused === undefined ? { spent, held } : { spent, held, refused };
}

/** What an update of a month gives: the month to write, if any, and the result; none for a malformed month. */
type MonthUpdate<A> = { readonly next?: MonthSpend; readonly result: A } | undefined;

/**
 * Reads one month and writes it back in one transaction. An update that
 * gives none found a malformed month: nothing is written, and the change
 * fails with `LedgerFailed`.
 */
type Change = <A>(
  month: string,
  update: (stored: unknown) => MonthUpdate<A>,
) => Effect.Effect<A, LedgerFailed>;

const malformed = new LedgerFailed({ detail: 'A stored month is malformed.' });

const notAmount = (what: string) =>
  Effect.fail(new LedgerFailed({ detail: `${what} is not a finite amount of at least 0.` }));

/**
 * The ledger's rules over any store of months, so the Durable Object and a
 * test apply the same ones. `read` gives a month as stored, and `change`
 * reads one month and writes it back in one transaction. A malformed month
 * fails every read and change, and an amount that is not finite and at
 * least 0 is never written.
 */
export function ledgerOf(
  read: (month: string) => Effect.Effect<unknown, LedgerFailed>,
  change: Change,
): SpendLedger {
  return {
    month: (month) =>
      read(month).pipe(
        Effect.flatMap((stored) => {
          const current = storedMonth(stored);
          return current ? Effect.succeed(current) : Effect.fail(malformed);
        }),
      ),
    reserve: (month, usd, limit) =>
      isAmount(usd)
        ? change(month, (stored) => {
            const current = storedMonth(stored);
            if (!current) {
              return;
            }
            return current.spent + current.held + usd > limit
              ? { next: { ...current, refused: true }, result: false }
              : { next: { ...current, held: current.held + usd }, result: true };
          })
        : notAmount('A hold'),
    settle: (month, held, usd) =>
      isAmount(held) && isAmount(usd)
        ? change(month, (stored) => {
            const current = storedMonth(stored);
            if (!current) {
              return;
            }
            return {
              next: {
                ...current,
                spent: current.spent + usd,
                held: Math.max(0, current.held - held),
              },
              result: undefined,
            };
          })
        : notAmount('A settled cost'),
  };
}

/**
 * A ledger in memory, for a test or a run that keeps nothing. A test may store a bad month.
 * @internal
 */
export function memorySpend(): SpendLedger & { readonly months: Map<string, unknown> } {
  const months = new Map<string, unknown>();
  const ledger = ledgerOf(
    (month) => Effect.sync(() => months.get(month)),
    (month, update) =>
      Effect.suspend(() => {
        const updated = update(months.get(month));
        if (!updated) {
          return Effect.fail(malformed);
        }
        if (updated.next) {
          months.set(month, updated.next);
        }
        return Effect.succeed(updated.result);
      }),
  );
  return { ...ledger, months };
}

const perMillion = (tokens: number, price: number) => (tokens * price) / 1_000_000;

/** The counts of one Workers AI call, as its usage names them. */
export type WorkersAiCounts = {
  readonly neurons?: number | null | undefined;
  readonly prompt?: number | undefined;
  readonly completion?: number | undefined;
  readonly cached?: number | null | undefined;
};

/**
 * The cost of one Workers AI call, when its usage is whole and valid: its
 * neurons, which Workers AI bills, when they are a finite total of at least
 * 0; else its tokens, when the prompt and the output both are whole counts
 * and the cached part is no more than the prompt. Undefined otherwise, so
 * the call stays at its hold.
 */
export function workersAiCostOf(counts: WorkersAiCounts): number | undefined {
  if (isAmount(counts.neurons)) {
    return (counts.neurons * ModelService.workersAiPrices.perThousandNeurons) / 1000;
  }
  const { prompt, completion } = counts;
  const cached = counts.cached ?? 0;
  if (!isCount(prompt) || !isCount(completion) || !isCount(cached) || cached > prompt) {
    return undefined;
  }
  return (
    perMillion(prompt - cached, ModelService.workersAiPrices.perMillionInput) +
    perMillion(cached, ModelService.workersAiPrices.perMillionCachedInput) +
    perMillion(completion, ModelService.workersAiPrices.perMillionOutput)
  );
}

/** The usage of one Claude message, as the API names it. */
export type ClaudeCounts = {
  readonly input_tokens?: number | null;
  readonly output_tokens?: number | null;
  readonly cache_read_input_tokens?: number | null;
  readonly cache_creation_input_tokens?: number | null;
};

/**
 * The cost of one Claude call, at the dearer prices of a long prompt, when
 * its usage is whole: input and output both whole counts, and each cache
 * count either none or a whole count. Undefined otherwise.
 */
export function claudeCostOf(usage: ClaudeCounts): number | undefined {
  const read = usage.cache_read_input_tokens ?? 0;
  const write = usage.cache_creation_input_tokens ?? 0;
  if (
    !isCount(usage.input_tokens) ||
    !isCount(usage.output_tokens) ||
    !isCount(read) ||
    !isCount(write)
  ) {
    return undefined;
  }
  return (
    perMillion(usage.input_tokens, ModelService.claudePrices.perMillionInput) +
    perMillion(read, ModelService.claudePrices.perMillionCacheRead) +
    perMillion(write, ModelService.claudePrices.perMillionCacheWrite) +
    perMillion(usage.output_tokens, ModelService.claudePrices.perMillionOutput)
  );
}

/** The usage of one Google Gemini OpenAI-compatible call. */
export type GoogleCounts = {
  readonly prompt?: number;
  readonly completion?: number;
  readonly cached?: number | null;
};

/**
 * The cost of one Google Gemini call at standard prices when prompt and
 * completion are whole counts and cached does not exceed prompt.
 */
export function googleCostOf(counts: GoogleCounts): number | undefined {
  const { prompt, completion } = counts;
  const cached = counts.cached ?? 0;
  if (!isCount(prompt) || !isCount(completion) || !isCount(cached) || cached > prompt) {
    return undefined;
  }
  return (
    perMillion(prompt - cached, ModelService.googlePrices.perMillionInput) +
    perMillion(cached, ModelService.googlePrices.perMillionCachedInput) +
    perMillion(completion, ModelService.googlePrices.perMillionOutput)
  );
}

/** The cost of one self-hosted OpenAI-compatible call: $0. */
export const openaiCostOf = () => 0;

/** The prices that a provider's hold uses: its dearest input price, and its output price. */
export type HoldPrices = { readonly perMillionInput: number; readonly perMillionOutput: number };

/** The hold prices of Workers AI: an uncached input token, and an output token. */
export const workersAiHold: HoldPrices = {
  perMillionInput: ModelService.workersAiPrices.perMillionInput,
  perMillionOutput: ModelService.workersAiPrices.perMillionOutput,
};

/** The hold prices of Claude: a cache write, its dearest input token, and an output token. */
export const claudeHold: HoldPrices = {
  perMillionInput: ModelService.claudePrices.perMillionCacheWrite,
  perMillionOutput: ModelService.claudePrices.perMillionOutput,
};

/** The hold prices of Google Gemini: an uncached input token, and an output token. */
export const googleHold: HoldPrices = {
  perMillionInput: ModelService.googlePrices.perMillionInput,
  perMillionOutput: ModelService.googlePrices.perMillionOutput,
};

/** The hold prices of a self-hosted OpenAI-compatible model: $0 per token. */
export const openaiHold = {
  perMillionInput: ModelService.openaiPrices.perMillionInput,
  perMillionOutput: ModelService.openaiPrices.perMillionOutput,
} as const satisfies HoldPrices;

/**
 * The tokens of framing that a prompt carries past its text: the roles and
 * markers of each message. More than any chat template here adds.
 */
const framingTokens = 1000;

/**
 * The worst case of one call: one input token for each character of its
 * prompt (no tokenizer makes more, in any script), with the framing, at the
 * dearest input price, and `maxTokens` output tokens.
 */
export function holdOf(prices: HoldPrices, prompt: ReadonlyArray<string>, maxTokens: number) {
  const characters = prompt.reduce((sum, text) => sum + text.length, 0);
  return (
    perMillion(characters + framingTokens, prices.perMillionInput) +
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

const thisMonth = Clock.currentTimeMillis.pipe(
  Effect.map((millis) => Budget.monthOf(new Date(millis))),
);

/** This month so far, settled and held, which `GET /studio/chat/spend` shows the owner. */
export const thisMonthSpend = (ledger: SpendLedger) => thisMonth.pipe(Effect.flatMap(ledger.month));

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
      .reserve(month, usd, Budget.monthlyModelBudgetUsd)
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
