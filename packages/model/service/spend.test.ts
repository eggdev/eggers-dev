import { expect, test } from 'bun:test';

import * as Budget from '@repo/model/contract/budget';
import type { ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import type { Charge, Provider } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import type { SpendLedger } from '@repo/model/service/spend';
import { LedgerFailed } from '@repo/model/types/ledger-failed';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Deferred, Duration, Effect, Fiber, Schema, Stream } from 'effect';
import { TestClock } from 'effect/testing';

const request: ModelRequest<{ readonly score: number }> = {
  instructions: 'Rate the thing.',
  context: 'The stable part.',
  question: 'The part that changes.',
  schema: { type: 'object' },
  decode: Schema.decodeUnknownOption(Schema.Struct({ score: Schema.Number })),
  maxTokens: 1000,
  effort: 'low',
};
const talk: ModelChatRequest = {
  instructions: 'Answer.',
  context: 'The stable part.',
  turns: [],
  said: 'Hello?',
  maxTokens: 800,
  effort: 'low',
};

/** The hold of `request` on Workers AI: its prompt characters by 3, and 1,000 output tokens. */
const askHold = Spend.holdOf(
  Spend.workersAiHold,
  [request.instructions, request.context, request.question, JSON.stringify(request.schema)],
  request.maxTokens,
);

/** A provider whose `ask` and `chat` run as a test says, and which counts its calls. */
function providerOf(
  run: {
    readonly ask?: (charge: Charge) => Effect.Effect<number, ModelFailed>;
    readonly chat?: (charge: Charge) => Stream.Stream<string, ModelFailed>;
  } = {},
) {
  const calls = { ask: 0, chat: 0 };
  const provider: Provider = {
    connected: true,
    hold: Spend.workersAiHold,
    ask: <A>(_asked: ModelRequest<A>, charge: Charge) =>
      Effect.suspend(() => {
        calls.ask += 1;
        return (run.ask?.(charge) ?? charge(0.001).pipe(Effect.as(1))).pipe(
          Effect.map((score) => ({
            output: { score } as A,
            usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
          })),
        );
      }),
    chat: (_said, charge) =>
      Stream.suspend(() => {
        calls.chat += 1;
        return (
          run.chat?.(charge) ??
          Stream.concat(Stream.make('Hi'), Stream.fromEffect(charge(0.001)).pipe(Stream.drain))
        );
      }),
  };
  return { provider, calls };
}

/** Runs an effect at a time, on the test clock. */
const at = <A, E>(time: string, effect: Effect.Effect<A, E>) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse(time));
      return yield* effect;
    }).pipe(Effect.provide(TestClock.layer())),
  );

const december = '2026-12-15T10:00:00Z';

/** A month of a ledger in memory, as the ledger reads it. */
const monthIn = (ledger: SpendLedger, month: string) => Effect.runSync(ledger.month(month));

test('a call that its worst case would take past the budget is refused, and nothing is called', async () => {
  const ledger = Spend.memorySpend();
  ledger.months.set('2026-12', { spent: 10 - askHold / 2, held: 0 });
  const { provider, calls } = providerOf();
  const model = Spend.budgeted(provider, ledger);
  expect(await at(december, Effect.result(model.ask(request)))).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'over-budget' },
  });
  expect(await at(december, Effect.result(Stream.runCollect(model.chat(talk))))).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'over-budget' },
  });
  expect(calls).toEqual({ ask: 0, chat: 0 });
  // With room for the hold, it runs and settles to what it cost.
  ledger.months.set('2026-12', { spent: 10 - askHold, held: 0 });
  expect(await at(december, Effect.result(model.ask(request)))).toMatchObject({
    _tag: 'Success',
  });
  expect(monthIn(ledger, '2026-12')?.spent).toBeCloseTo(10 - askHold + 0.001, 12);
  expect(monthIn(ledger, '2026-12')?.held).toBeCloseTo(0, 12);
});

test('two calls at once with room left for one hold cannot both pass the cap', async () => {
  const ledger = Spend.memorySpend();
  const before = 10 - askHold * 1.5;
  ledger.months.set('2026-12', { spent: before, held: 0 });
  const go = Effect.runSync(Deferred.make<boolean>());
  const { provider, calls } = providerOf({
    ask: (charge) => Deferred.await(go).pipe(Effect.andThen(charge(0.004)), Effect.as(1)),
  });
  const model = Spend.budgeted(provider, ledger);
  const [first, second] = await at(
    december,
    Effect.gen(function* () {
      const one = yield* Effect.forkChild(Effect.result(model.ask(request)));
      yield* Effect.yieldNow;
      const two = yield* Effect.result(model.ask(request));
      yield* Deferred.succeed(go, true);
      return [yield* Fiber.join(one), two];
    }),
  );
  expect(first).toMatchObject({ _tag: 'Success' });
  expect(second).toMatchObject({ _tag: 'Failure', failure: { problem: 'over-budget' } });
  expect(calls.ask).toBe(1);
  expect(monthIn(ledger, '2026-12')?.spent).toBeCloseTo(before + 0.004, 12);
  expect(monthIn(ledger, '2026-12')?.held).toBeCloseTo(0, 12);
});

test('a call that never charges, or fails, or whose settle fails, stays charged at its hold', async () => {
  const ledger = Spend.memorySpend();
  const silent = Spend.budgeted(providerOf({ ask: () => Effect.succeed(1) }).provider, ledger);
  await at(december, silent.ask(request));
  expect(monthIn(ledger, '2026-12')).toEqual({ spent: askHold, held: 0 });
  const failing = Spend.budgeted(
    providerOf({ ask: () => Effect.fail(new ModelFailed({ problem: 'unreadable', detail: '' })) })
      .provider,
    ledger,
  );
  await at(december, Effect.result(failing.ask(request)));
  expect(monthIn(ledger, '2026-12')?.spent).toBeCloseTo(askHold * 2, 12);
  // A settle that fails leaves the hold held, so the next call still sees it.
  const broken: SpendLedger = {
    ...ledger,
    settle: () => Effect.fail(new LedgerFailed({ detail: 'disk full' })),
  };
  await at(december, Spend.budgeted(providerOf().provider, broken).ask(request));
  expect(monthIn(ledger, '2026-12')?.held).toBeCloseTo(askHold, 12);
  const month = monthIn(ledger, '2026-12');
  expect(month.spent + month.held).toBeCloseTo(askHold * 3, 12);
});

test('a ledger that cannot be read admits nothing', async () => {
  const ledger: SpendLedger = {
    ...Spend.memorySpend(),
    reserve: () => Effect.fail(new LedgerFailed({ detail: 'gone' })),
  };
  const { provider, calls } = providerOf();
  expect(
    await at(december, Effect.result(Spend.budgeted(provider, ledger).ask(request))),
  ).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'busy' },
  });
  expect(calls.ask).toBe(0);
});

test('a call admitted on the last second of a month is charged to that month', async () => {
  const ledger = Spend.memorySpend();
  const { provider } = providerOf({
    ask: (charge) =>
      TestClock.adjust(Duration.seconds(5)).pipe(Effect.andThen(charge(0.02)), Effect.as(1)),
  });
  await at('2026-12-31T23:59:58Z', Spend.budgeted(provider, ledger).ask(request));
  expect(monthIn(ledger, '2026-12')).toEqual({ spent: 0.02, held: 0 });
  expect(ledger.months.get('2027-01')).toBeUndefined();
  expect(Budget.monthOf(new Date('2026-12-31T23:59:59-05:00'))).toBe('2027-01');
});

test('a talk settles to its charge when it ends, and stays at its hold when cut short', async () => {
  const ledger = Spend.memorySpend();
  const chatHold = Spend.holdOf(
    Spend.workersAiHold,
    [talk.instructions, talk.context, talk.said],
    800,
  );
  const model = Spend.budgeted(providerOf().provider, ledger);
  expect(await at(december, Stream.runCollect(model.chat(talk)))).toEqual(['Hi']);
  expect(monthIn(ledger, '2026-12')).toEqual({ spent: 0.001, held: 0 });
  const endless = Spend.budgeted(
    providerOf({ chat: () => Stream.concat(Stream.make('I led'), Stream.never) }).provider,
    ledger,
  );
  await at(december, Stream.runCollect(endless.chat(talk).pipe(Stream.take(1))));
  expect(monthIn(ledger, '2026-12')?.spent).toBeCloseTo(0.001 + chatHold, 12);
  expect(monthIn(ledger, '2026-12')?.held).toBeCloseTo(0, 12);
});

test('a provider that is not connected calls through with no hold', async () => {
  const ledger = Spend.memorySpend();
  const { calls, provider } = providerOf();
  const model = Spend.budgeted({ ...provider, connected: false }, ledger);
  expect(model.connected).toBe(false);
  const answer = await Effect.runPromise(model.ask(request));
  expect(answer.output).toEqual({ score: 1 });
  expect(await Effect.runPromise(Stream.runCollect(model.chat(talk)))).toEqual(['Hi']);
  expect(calls).toEqual({ ask: 1, chat: 1 });
  expect(ledger.months.size).toBe(0);
});

test('a hold prices every prompt character as a token, with the framing, at the dearest input price, and maxTokens out', () => {
  expect(Spend.holdOf(Spend.workersAiHold, ['abcdef', 'g'], 1000)).toBeCloseTo(
    ((7 + 1000) * 0.3 + 1000 * 1.2) / 1e6,
    15,
  );
  expect(Spend.holdOf(Spend.claudeHold, ['abc'], 10)).toBeCloseTo(
    ((3 + 1000) * 0.625 + 10 * 2.5) / 1e6,
    15,
  );
  expect(Spend.holdOf(Spend.openaiHold, ['abc'], 1000)).toBe(0);
  expect(Spend.openaiCostOf()).toBe(0);
});

test('a hold of a non-Latin prompt covers the bill of a tokenizer that makes a token of each character', () => {
  const japanese = '経'.repeat(900);
  const hold = Spend.holdOf(Spend.workersAiHold, [japanese], 1000);
  // DeepSeek made 900 tokens of 900 Japanese characters; the chat template adds a few more.
  const bill = Spend.workersAiCostOf({ prompt: 900 + 40, completion: 1000, cached: 0 });
  expect(bill).toBeDefined();
  expect(hold).toBeGreaterThanOrEqual(bill ?? Infinity);
  // A surrogate pair counts as two characters, so an emoji prompt is held for two tokens each.
  expect(Spend.holdOf(Spend.workersAiHold, ['😀'], 0)).toBeCloseTo((1002 * 0.3) / 1e6, 15);
});

test('a Workers AI call costs its neurons, or its whole token counts, and nothing that is not whole', () => {
  expect(Spend.workersAiCostOf({ neurons: 20 })).toBeCloseTo(0.00022, 12);
  expect(Spend.workersAiCostOf({ neurons: 0, prompt: 5, completion: 5 })).toBe(0);
  const byTokens = (88 * 0.3 + 2752 * 0.006 + 99 * 1.2) / 1_000_000;
  expect(Spend.workersAiCostOf({ prompt: 2840, completion: 99, cached: 2752 })).toBeCloseTo(
    byTokens,
    12,
  );
  expect(Spend.workersAiCostOf({ neurons: null, prompt: 2840, completion: 99 })).toBeCloseTo(
    (2840 * 0.3 + 99 * 1.2) / 1_000_000,
    12,
  );
  // A fit rating that a live call measured: its neurons and its tokens agree.
  expect(Spend.workersAiCostOf({ neurons: 819.6513 })).toBeCloseTo(
    Spend.workersAiCostOf({ prompt: 1419, completion: 7488, cached: 1344 }) ?? 0,
    6,
  );
  for (const counts of [
    { completion: 0 },
    { prompt: 10 },
    { prompt: 10, completion: 1.5 },
    { prompt: -1, completion: 3 },
    { prompt: 10, completion: 3, cached: 11 },
    { prompt: Number.NaN, completion: 3 },
    { neurons: -2 },
    { neurons: Number.POSITIVE_INFINITY },
    {},
  ]) {
    expect({ counts, cost: Spend.workersAiCostOf(counts) }).toEqual({ counts, cost: undefined });
  }
});

test('a Claude call costs its whole counts at the dearer long-prompt prices, and nothing that is not whole', () => {
  expect(
    Spend.claudeCostOf({
      input_tokens: 88,
      output_tokens: 99,
      cache_read_input_tokens: 2752,
      cache_creation_input_tokens: 1000,
    }),
  ).toBeCloseTo((88 * 0.5 + 2752 * 0.05 + 1000 * 0.625 + 99 * 2.5) / 1_000_000, 12);
  expect(
    Spend.claudeCostOf({ input_tokens: 10, output_tokens: 2, cache_read_input_tokens: null }),
  ).toBeCloseTo((10 * 0.5 + 2 * 2.5) / 1_000_000, 12);
  expect(Spend.claudeCostOf({ input_tokens: 10 })).toBeUndefined();
  expect(Spend.claudeCostOf({ input_tokens: 10, output_tokens: Number.NaN })).toBeUndefined();
  expect(
    Spend.claudeCostOf({ input_tokens: 10, output_tokens: 2, cache_read_input_tokens: -1 }),
  ).toBeUndefined();
});

test('the ledger writes no amount that is not finite and at least 0', async () => {
  const ledger = Spend.memorySpend();
  for (const usd of [Number.NaN, Number.POSITIVE_INFINITY, -0.01]) {
    expect(
      await Effect.runPromise(Effect.result(ledger.reserve('2026-12', usd, 10))),
    ).toMatchObject({
      _tag: 'Failure',
      failure: { _tag: 'LedgerFailed' },
    });
    expect(await Effect.runPromise(Effect.result(ledger.settle('2026-12', 0, usd)))).toMatchObject({
      _tag: 'Failure',
    });
  }
  expect(ledger.months.size).toBe(0);
});

test('a malformed stored month admits nothing, and is never written over', async () => {
  for (const stored of [
    { spent: Number.NaN, held: 0 },
    { spent: 1 },
    'ten',
    { spent: 1, held: -1 },
  ]) {
    const ledger = Spend.memorySpend();
    ledger.months.set('2026-12', stored);
    const { provider, calls } = providerOf();
    expect(
      await at(december, Effect.result(Spend.budgeted(provider, ledger).ask(request))),
    ).toMatchObject({
      _tag: 'Failure',
      failure: { problem: 'busy' },
    });
    expect(calls.ask).toBe(0);
    expect(ledger.months.get('2026-12')).toEqual(stored);
    expect(await Effect.runPromise(Effect.result(ledger.month('2026-12')))).toMatchObject({
      _tag: 'Failure',
    });
  }
});

test('a month that refused a call says so, for the studio', async () => {
  const ledger = Spend.memorySpend();
  ledger.months.set('2026-12', { spent: 9.9999, held: 0 });
  await at(december, Effect.result(Spend.budgeted(providerOf().provider, ledger).ask(request)));
  expect(monthIn(ledger, '2026-12')).toEqual({ spent: 9.9999, held: 0, refused: true });
});

test('the words of the budget name its sum and the day it resets', () => {
  expect(Budget.budgetResetOf(new Date('2026-12-03T09:00:00Z')).toISOString()).toBe(
    '2027-01-01T00:00:00.000Z',
  );
  expect(Budget.budgetUsedUp(Budget.budgetResetOf(new Date('2026-12-03T09:00:00Z')))).toBe(
    "This month's model budget of $10 is used up. It resets on January 1, 2027.",
  );
  expect(Budget.spendLine(1.234)).toBe('Model spend this month: $1.23 of $10');
  expect(Budget.spendLine(0, 12.5)).toBe('Model spend this month: $0.00 of $12.50');
});
