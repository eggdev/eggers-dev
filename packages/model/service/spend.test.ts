import { expect, test } from 'bun:test';

import {
  budgetResetOf,
  budgetUsedUp,
  monthOf,
  monthlyModelBudgetUsd,
  spendLine,
} from '@repo/model/contract/budget';
import { Model } from '@repo/model/service/model';
import type { ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import {
  budgeted,
  claudeCostOf,
  memorySpend,
  recorderOf,
  workersAiCostOf,
} from '@repo/model/service/spend';
import { fakeModel } from '@repo/model/testing/model';
import { Effect, Schema, Stream } from 'effect';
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

/** Runs an effect at a time, with the test clock. */
const at = <A, E>(time: string, effect: Effect.Effect<A, E, Model>, model = fakeModel()) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse(time));
      return yield* effect;
    }).pipe(Effect.provide(model.layer), Effect.provide(TestClock.layer())),
  );

/** Asks and talks once through the budget, and says what each gave. */
function callBoth(store: ReturnType<typeof memorySpend>) {
  return Effect.gen(function* () {
    const model = budgeted(yield* Model, store);
    return {
      asked: yield* Effect.result(model.ask(request)),
      talked: yield* Effect.result(Stream.runCollect(model.chat(talk))),
    };
  });
}

test('a month under its budget calls the model, and at or over it refuses with no call', async () => {
  const store = memorySpend();
  const model = fakeModel();
  model.answer({ json: { score: 4 } }, { text: 'Hi there' });
  await Effect.runPromise(store.add('2026-12', monthlyModelBudgetUsd - 0.01));
  expect(await at('2026-12-15T10:00:00Z', callBoth(store), model)).toMatchObject({
    asked: { _tag: 'Success' },
    talked: { _tag: 'Success' },
  });
  for (const spent of [0.01, 3]) {
    await Effect.runPromise(store.add('2026-12', spent));
    expect(await at('2026-12-31T23:59:59Z', callBoth(store), model)).toMatchObject({
      asked: { _tag: 'Failure', failure: { problem: 'over-budget' } },
      talked: { _tag: 'Failure', failure: { problem: 'over-budget' } },
    });
  }
  expect(model.requests).toHaveLength(1);
  expect(model.chats).toHaveLength(1);
});

test('a new month starts at nothing spent, by UTC', async () => {
  const store = memorySpend();
  const model = fakeModel();
  model.answer({ json: { score: 4 } }, { text: 'Hi' });
  await Effect.runPromise(store.add('2026-12', 12));
  expect(await at('2027-01-01T00:00:00Z', callBoth(store), model)).toMatchObject({
    asked: { _tag: 'Success' },
    talked: { _tag: 'Success' },
  });
  expect(monthOf(new Date('2026-12-31T23:59:59-05:00'))).toBe('2027-01');
});

test('each cost records in the month the call ended, and a cost of 0 writes nothing', async () => {
  const store = memorySpend();
  const record = recorderOf(store);
  await at('2026-11-30T23:59:00Z', record(0.25));
  await at('2026-12-01T00:01:00Z', Effect.andThen(record(0.5), record(0)));
  expect(await Effect.runPromise(store.spent('2026-11'))).toBe(0.25);
  expect(await Effect.runPromise(store.spent('2026-12'))).toBe(0.5);
});

test('a model that is not connected passes through the budget untouched', async () => {
  const store = memorySpend();
  await Effect.runPromise(store.add(monthOf(new Date()), 99));
  const model = {
    connected: false,
    ask: () => Effect.die('unused'),
    chat: () => Stream.die('unused'),
  } satisfies Model['Service'];
  expect(budgeted(model, store)).toBe(model);
});

test('a Workers AI call costs its neurons, or its tokens at the prices of the model', () => {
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
    (88 * 0.1 + 2752 * 0.01 + 1000 * 0.125 + 99 * 0.5) / 1_000_000,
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
