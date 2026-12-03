import { expect, test } from 'bun:test';

import { Effect } from 'effect';

import { storageSpend } from '@/spend-ledger';
import type { LedgerStorage } from '@/spend-ledger';

/**
 * A storage that keeps values in a map. A transaction works on a copy and
 * writes it back only when it ends; `failWrites` makes each write throw, so
 * the transaction rolls back, as a failed one does in a Durable Object.
 */
function fakeStorage() {
  const values = new Map<string, unknown>();
  const state = { failWrites: false };
  const storage: LedgerStorage = {
    get: <T>(key: string) => Promise.resolve(values.get(key) as T | undefined),
    transaction: async <T>(
      closure: (txn: Parameters<Parameters<LedgerStorage['transaction']>[0]>[0]) => Promise<T>,
    ) => {
      const copy = new Map(values);
      const result = await closure({
        get: <V>(key: string) => Promise.resolve(copy.get(key) as V | undefined),
        put: (key, value) => {
          if (state.failWrites) {
            return Promise.reject(new Error('The storage refused the write.'));
          }
          copy.set(key, value);
          return Promise.resolve();
        },
      });
      for (const [key, value] of copy) {
        values.set(key, value);
      }
      return result;
    },
  };
  return { storage, values, state };
}

test('a hold and its settle each persist the month in one transaction', async () => {
  const { storage, values } = fakeStorage();
  const ledger = storageSpend(storage);
  expect(await Effect.runPromise(ledger.reserve('2026-12', 4, 10))).toBe(true);
  expect(await Effect.runPromise(ledger.reserve('2026-12', 7, 10))).toBe(false);
  // The refusal is recorded, so the studio can name the budget.
  expect(values.get('model/spend/2026-12')).toEqual({ spent: 0, held: 4, refused: true });
  await Effect.runPromise(ledger.settle('2026-12', 4, 1.5));
  expect(await Effect.runPromise(ledger.month('2026-12'))).toEqual({
    spent: 1.5,
    held: 0,
    refused: true,
  });
});

test('a failed write changes nothing, so a hold that cannot settle still counts for the next call', async () => {
  const { storage, values, state } = fakeStorage();
  const ledger = storageSpend(storage);
  await Effect.runPromise(ledger.reserve('2026-12', 6, 10));
  state.failWrites = true;
  expect(await Effect.runPromise(Effect.result(ledger.settle('2026-12', 6, 0.5)))).toMatchObject({
    _tag: 'Failure',
    failure: { _tag: 'LedgerFailed' },
  });
  expect(values.get('model/spend/2026-12')).toEqual({ spent: 0, held: 6 });
  state.failWrites = false;
  expect(await Effect.runPromise(ledger.reserve('2026-12', 5, 10))).toBe(false);
  expect(await Effect.runPromise(ledger.month('2026-12'))).toEqual({
    spent: 0,
    held: 6,
    refused: true,
  });
});

test('a malformed stored month admits nothing and is not written over; a bad amount is never written', async () => {
  const { storage, values } = fakeStorage();
  const ledger = storageSpend(storage);
  values.set('model/spend/2026-12', { spent: 'lots', held: 0 });
  expect(await Effect.runPromise(Effect.result(ledger.reserve('2026-12', 0.01, 10)))).toMatchObject(
    {
      _tag: 'Failure',
      failure: { _tag: 'LedgerFailed' },
    },
  );
  expect(await Effect.runPromise(Effect.result(ledger.month('2026-12')))).toMatchObject({
    _tag: 'Failure',
  });
  expect(values.get('model/spend/2026-12')).toEqual({ spent: 'lots', held: 0 });
  expect(
    await Effect.runPromise(Effect.result(ledger.settle('2027-01', 0, Number.NaN))),
  ).toMatchObject({
    _tag: 'Failure',
  });
  expect(values.has('model/spend/2027-01')).toBe(false);
});
