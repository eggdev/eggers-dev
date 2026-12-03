import { ledgerOf } from '@repo/model/service/spend';
import type { MonthSpend, SpendLedger } from '@repo/model/service/spend';
import { LedgerFailed } from '@repo/model/types/ledger-failed';
import { Effect } from 'effect';

/** A transaction of the storage, as the ledger uses it. */
type LedgerTransaction = {
  readonly get: <T>(key: string) => Promise<T | undefined>;
  readonly put: <T>(key: string, value: T) => Promise<void>;
};

/**
 * The part of a Durable Object's storage that the ledger uses, which
 * `DurableObjectStorage` gives. A test passes a fake one.
 */
export type LedgerStorage = {
  readonly get: <T>(key: string) => Promise<T | undefined>;
  readonly transaction: <T>(closure: (txn: LedgerTransaction) => Promise<T>) => Promise<T>;
};

/** The storage key of a month's model spend. */
const spendKey = (month: string) => `model/spend/${month}`;

/**
 * The ledger of the model's spend, under `model/spend/<YYYY-MM>` in the
 * object's storage, so the monthly budget holds while the object sleeps.
 * Each hold and each settle reads and writes its month in one transaction,
 * so two calls at once cannot both take the last of the budget. A failed
 * write changes nothing: a hold that cannot settle stays held. The model
 * package has no table, and its seam is built outside the database of the
 * packages, so it keeps one record a month here.
 */
export function storageSpend(storage: LedgerStorage): SpendLedger {
  return ledgerOf(
    (month) =>
      Effect.tryPromise({
        try: () => storage.get<MonthSpend>(spendKey(month)),
        catch: () => new LedgerFailed({ detail: 'The spend ledger could not be read.' }),
      }),
    (month, update) =>
      Effect.tryPromise({
        try: () =>
          storage.transaction(async (txn) => {
            const { next, result } = update(
              (await txn.get<MonthSpend>(spendKey(month))) ?? { spent: 0, held: 0 },
            );
            if (next) {
              await txn.put(spendKey(month), next);
            }
            return result;
          }),
        catch: () => new LedgerFailed({ detail: 'The spend ledger could not be written.' }),
      }),
  );
}
