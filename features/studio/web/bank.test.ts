import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/bank-screen';
import * as Web from '@features/studio/web/bank';
import * as Bank from '@repo/bank/contract/bank';
import * as Runtime from '@repo/bank/runtime/client';
import * as BankUi from '@repo/bank/ui/bank';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect } from 'effect';

test('the bank screen accepts the Studio pulse prop', () => {
  expect(Web.BankScreen.props.make({ pulseVersion: 2 })).toEqual({ pulseVersion: 2 });
});

test('a server-only privacy change stays pending and a rejection reaches the status', async () => {
  const { bankClient } = Runtime;
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  pool.run(Bank.addProject, { id: 'project', roleId: '' });
  pool.run(Bank.addFact, { id: 'fact', projectId: 'project', text: 'Saved three hours.' });
  const rejection = await Effect.runPromise(
    Effect.gen(function* () {
      const tx = yield* BankUi.runBankCommand(Bank.markPrivate, {
        record: 'fact',
        id: 'fact',
        private: true,
      });
      expect(pool.get(Bank.factRecord, 'fact')?.private).toBe(false);
      expect(pool.isPending(tx)).toBe(true);
      return yield* Screen.acknowledged(
        Effect.sync(() => {
          pool.settle([
            {
              transactionId: tx,
              status: 'rejected',
              syncId: null,
              reason: 'Denied',
              code: 'forbidden',
            },
          ]);
          return tx;
        }),
      );
    }).pipe(Effect.provide(Client.ClientSync.layer(pool))),
  );
  expect(rejection).toBe('Denied');
  expect(pool.get(Bank.factRecord, 'fact')?.private).toBe(false);
});
