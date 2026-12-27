import { expect, test } from 'bun:test';

import * as Bank from '@repo/bank/contract/bank';
import * as Tree from '@repo/bank/contract/tree';
import { bankClient } from '@repo/bank/runtime/client';
import * as Ui from '@repo/bank/ui/bank';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Stream } from 'effect';

test('the bank streams read eager records produced by optimistic commands', async () => {
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  const [snapshot, transactionId] = await Effect.runPromise(
    Effect.gen(function* () {
      const saved = yield* Ui.runBankCommand(Bank.addRole, {
        id: 'r1',
        employer: 'Quillfeather Systems',
      });
      yield* Ui.runBankCommand(Bank.addProject, { id: 'p1', roleId: 'r1' });
      yield* Ui.runBankCommand(Bank.addFact, { id: 'f1', projectId: 'p1', text: 'One fact.' });
      const trees = yield* Stream.runCollect(Stream.take(Ui.bank, 1));
      return [trees[0], saved] as const;
    }).pipe(Effect.provide(Client.ClientSync.layer(pool))),
  );
  expect(snapshot?.roles.map(({ role }) => [role.id, role.employer])).toEqual([
    ['r1', 'Quillfeather Systems'],
  ]);
  expect(snapshot && Tree.factCountOf(snapshot)).toBe(1);
  expect(pool.isPending(transactionId)).toBe(true);
});
