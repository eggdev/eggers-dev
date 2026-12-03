import { expect, test } from 'bun:test';

import { budgetResetOf, budgetUsedUp, monthOf, spendLine } from '@repo/model/contract/budget';
import type { ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import type { Charge, Provider } from '@repo/model/service/provider';
import {
  budgeted,
  claudeCostOf,
  claudeHold,
  holdOf,
  memorySpend,
  workersAiCostOf,
  workersAiHold,
} from '@repo/model/service/spend';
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
const askHold = holdOf(
  workersAiHold,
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
    hold: workersAiHold,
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

test('a call that its worst case would take past the budget is refused, and nothing is called', async () => {
  const ledger = memorySpend();
  ledger.months.set('2026-12', { spent: 10 - askHold / 2, held: 0 });
  const { provider, calls } = providerOf();
  const model = budgeted(provider, ledger);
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
  expect(ledger.months.get('2026-12')?.spent).toBeCloseTo(10 - askHold + 0.001, 12);
  expect(ledger.months.get('2026-12')?.held).toBeCloseTo(0, 12);
});

test('two calls at once with room left for one hold cannot both pass the cap', async () => {
  const ledger = memorySpend();
  const before = 10 - askHold * 1.5;
  ledger.months.set('2026-12', { spent: before, held: 0 });
  const go = Effect.runSync(Deferred.make<boolean>());
  const { provider, calls } = providerOf({
    ask: (charge) => Deferred.await(go).pipe(Effect.andThen(charge(0.004)), Effect.as(1)),
  });
  const model = budgeted(provider, ledger);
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
  expect(ledger.months.get('2026-12')?.spent).toBeCloseTo(before + 0.004, 12);
  expect(ledger.months.get('2026-12')?.held).toBeCloseTo(0, 12);
});

test('a call that never charges, or fails, or whose settle fails, stays charged at its hold', async () => {
  const ledger = memorySpend();
  const silent = budgeted(providerOf({ ask: () => Effect.succeed(1) }).provider, ledger);
  await at(december, silent.ask(request));
  expect(ledger.months.get('2026-12')).toEqual({ spent: askHold, held: 0 });
  const failing = budgeted(
    providerOf({ ask: () => Effect.fail(new ModelFailed({ problem: 'unreadable', detail: '' })) })
      .provider,
    ledger,
  );
  await at(december, Effect.result(failing.ask(request)));
  expect(ledger.months.get('2026-12')?.spent).toBeCloseTo(askHold * 2, 12);
  // A settle that fails leaves the hold held, so the next call still sees it.
  const broken: SpendLedger = {
    ...ledger,
    settle: () => Effect.fail(new LedgerFailed({ detail: 'disk full' })),
  };
  await at(december, budgeted(providerOf().provider, broken).ask(request));
  expect(ledger.months.get('2026-12')?.held).toBeCloseTo(askHold, 12);
  expect(await Effect.runPromise(ledger.spent('2026-12'))).toBeCloseTo(askHold * 3, 12);
});

test('a ledger that cannot be read admits nothing', async () => {
  const ledger: SpendLedger = {
    ...memorySpend(),
    reserve: () => Effect.fail(new LedgerFailed({ detail: 'gone' })),
  };
  const { provider, calls } = providerOf();
  expect(await at(december, Effect.result(budgeted(provider, ledger).ask(request)))).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'busy' },
  });
  expect(calls.ask).toBe(0);
});

test('a call admitted on the last second of a month is charged to that month', async () => {
  const ledger = memorySpend();
  const { provider } = providerOf({
    ask: (charge) =>
      TestClock.adjust(Duration.seconds(5)).pipe(Effect.andThen(charge(0.02)), Effect.as(1)),
  });
  await at('2026-12-31T23:59:58Z', budgeted(provider, ledger).ask(request));
  expect(ledger.months.get('2026-12')).toEqual({ spent: 0.02, held: 0 });
  expect(ledger.months.get('2027-01')).toBeUndefined();
  expect(monthOf(new Date('2026-12-31T23:59:59-05:00'))).toBe('2027-01');
});

test('a talk settles to its charge when it ends, and stays at its hold when cut short', async () => {
  const ledger = memorySpend();
  const chatHold = holdOf(workersAiHold, [talk.instructions, talk.context, talk.said], 800);
  const model = budgeted(providerOf().provider, ledger);
  expect(await at(december, Stream.runCollect(model.chat(talk)))).toEqual(['Hi']);
  expect(ledger.months.get('2026-12')).toEqual({ spent: 0.001, held: 0 });
  const endless = budgeted(
    providerOf({ chat: () => Stream.concat(Stream.make('I led'), Stream.never) }).provider,
    ledger,
  );
  await at(december, Stream.runCollect(endless.chat(talk).pipe(Stream.take(1))));
  expect(ledger.months.get('2026-12')?.spent).toBeCloseTo(0.001 + chatHold, 12);
  expect(ledger.months.get('2026-12')?.held).toBeCloseTo(0, 12);
});

test('a provider that is not connected calls through with no hold', () => {
  const ledger = memorySpend();
  const model = budgeted(
    { ...providerOf().provider, connected: false, ask: () => Effect.die('unused') },
    ledger,
  );
  expect(model.connected).toBe(false);
  expect(ledger.months.size).toBe(0);
});

test('a hold prices every 3 prompt characters as a token at the dearest input price, and maxTokens out', () => {
  expect(holdOf(workersAiHold, ['abcdef', 'g'], 1000)).toBeCloseTo(
    (3 * 0.3 + 1000 * 1.2) / 1e6,
    15,
  );
  expect(holdOf(claudeHold, ['abc'], 10)).toBeCloseTo((1 * 0.625 + 10 * 2.5) / 1e6, 15);
});

test('a Workers AI call costs its neurons, or its tokens; a Claude call the dearer long-prompt prices', () => {
  const usage = { inputTokens: 88, outputTokens: 99, cacheReadTokens: 2752, cacheWriteTokens: 0 };
  expect(workersAiCostOf(usage, 20)).toBeCloseTo(0.00022, 12);
  const byTokens = (88 * 0.3 + 2752 * 0.006 + 99 * 1.2) / 1_000_000;
  expect(workersAiCostOf(usage)).toBeCloseTo(byTokens, 12);
  expect(workersAiCostOf(usage, 0)).toBeCloseTo(byTokens, 12);
  // A fit rating that a live call measured: its neurons and its tokens agree.
  const rating = {
    inputTokens: 75,
    outputTokens: 7488,
    cacheReadTokens: 1344,
    cacheWriteTokens: 0,
  };
  expect(workersAiCostOf(rating, 819.6513)).toBeCloseTo(workersAiCostOf(rating), 6);
  expect(claudeCostOf({ ...usage, cacheWriteTokens: 1000 })).toBeCloseTo(
    (88 * 0.5 + 2752 * 0.05 + 1000 * 0.625 + 99 * 2.5) / 1_000_000,
    12,
  );
});

test('the words of the budget name its sum and the day it resets', () => {
  expect(budgetResetOf(new Date('2026-12-03T09:00:00Z')).toISOString()).toBe(
    '2027-01-01T00:00:00.000Z',
  );
  expect(budgetUsedUp(budgetResetOf(new Date('2026-12-03T09:00:00Z')))).toBe(
    "This month's model budget of $10 is used up. It resets on January 1, 2027.",
  );
  expect(spendLine(1.234)).toBe('Model spend this month: $1.23 of $10');
  expect(spendLine(0, 12.5)).toBe('Model spend this month: $0.00 of $12.50');
});
