import { afterEach, expect, spyOn, test } from 'bun:test';

import { modelSpend, refreshModelSpend, subscribeModelSpendAt } from '@/lib/studio/ask-studio-chat';
import { modelRunsOf, spendViewOf } from '@/lib/studio/model-spend';

let restore = () => {};
afterEach(() => {
  restore();
});

/** A server that answers the spend route with this month's spend, rising by a cent each time. */
function spendServer() {
  const asked = { count: 0 };
  const answer = () => {
    asked.count += 1;
    return Promise.resolve(
      Response.json({
        spentUsd: asked.count / 100,
        budgetUsd: 10,
        resetsOn: '2027-01-01T00:00:00.000Z',
        refused: false,
      }),
    );
  };
  const spy = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(answer, { preconnect: fetch.preconnect }),
  );
  restore = () => spy.mockRestore();
  return asked;
}

const settle = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 5);
  });

test('the spend is asked for again when a run starts or settles, and on each focus of the window', async () => {
  const asked = spendServer();
  const rating = modelRunsOf([{ state: 'rating' }], []);
  const rated = modelRunsOf([{ state: 'rated' }], [{ state: 'ready' }]);
  expect(rated).not.toBe(rating);
  // The first subscription asks once; the same state keeps the same subscription.
  const first = subscribeModelSpendAt(rating);
  expect(subscribeModelSpendAt(rating)).toBe(first);
  const unsubscribe = first(() => {});
  await settle();
  expect(asked.count).toBe(1);
  // A rating that settles changes the state, and React subscribes again.
  const subscribeRated = subscribeModelSpendAt(rated);
  expect(subscribeRated).not.toBe(first);
  const again = subscribeRated(() => {});
  unsubscribe();
  await settle();
  expect(asked.count).toBe(2);
  globalThis.dispatchEvent(new Event('focus'));
  await settle();
  expect(asked.count).toBe(3);
  expect(modelSpend()?.spentUsd).toBe(0.03);
  // With no subscriber left, a focus asks nothing.
  again();
  globalThis.dispatchEvent(new Event('focus'));
  await settle();
  expect(asked.count).toBe(3);
});

test('an older answer that comes after a newer one is dropped', async () => {
  const answers: Array<(spentUsd: number) => void> = [];
  const pending = () =>
    new Promise<Response>((resolve) => {
      answers.push((spentUsd) => {
        resolve(
          Response.json({
            spentUsd,
            budgetUsd: 10,
            resetsOn: '2027-01-01T00:00:00.000Z',
            refused: false,
          }),
        );
      });
    });
  const spy = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(pending, { preconnect: fetch.preconnect }),
  );
  restore = () => spy.mockRestore();
  const older = refreshModelSpend();
  const newer = refreshModelSpend();
  answers[1]?.(9.5);
  await newer;
  answers[0]?.(10);
  await older;
  expect(modelSpend()?.spentUsd).toBe(9.5);
});

const resetsOn = '2027-01-01T00:00:00.000Z';
const usedUp = "This month's model budget of $10 is used up. It resets on January 1, 2027.";

test('the budget line shows once the budget refused a call this month, or the month spent it all', () => {
  expect(spendViewOf({ spentUsd: 9.99, budgetUsd: 10, resetsOn, refused: false })).toEqual({
    line: 'Model spend this month: $9.99 of $10',
    usedUp: null,
  });
  // A fit's hold of about 4 cents did not fit in the last cent, so the month refused it.
  expect(spendViewOf({ spentUsd: 9.99, budgetUsd: 10, resetsOn, refused: true })?.usedUp).toBe(
    usedUp,
  );
  expect(spendViewOf({ spentUsd: 10, budgetUsd: 10, resetsOn, refused: false })?.usedUp).toBe(
    usedUp,
  );
  expect(spendViewOf()).toBeNull();
});
