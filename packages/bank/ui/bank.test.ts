import { expect, test } from 'bun:test';

import * as Bank from '@repo/bank/contract/bank';
import { bankClient } from '@repo/bank/runtime/client';
import * as Ui from '@repo/bank/ui/bank';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Stream } from 'effect';

test('the bank streams read eager records produced by optimistic commands', async () => {
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  const [ids, role, counts, transactionId] = await Effect.runPromise(
    Effect.gen(function* () {
      const saved = yield* Ui.runBankCommand(Bank.addRole, {
        id: 'r1',
        employer: 'Quillfeather Systems',
      });
      yield* Ui.runBankCommand(Bank.addProject, { id: 'p1', roleId: 'r1' });
      yield* Ui.runBankCommand(Bank.addFact, { id: 'f1', projectId: 'p1', text: 'One fact.' });
      const eagerIds = yield* Stream.runCollect(Stream.take(Ui.roleIds, 1));
      const eagerRole = yield* Stream.runCollect(Stream.take(Ui.role('r1'), 1));
      const eagerCounts = yield* Stream.runCollect(Stream.take(Ui.factCount, 1));
      return [eagerIds, eagerRole, eagerCounts, saved] as const;
    }).pipe(Effect.provide(Client.ClientSync.layer(pool))),
  );
  expect(ids).toEqual([['r1']]);
  expect(role[0]?.employer).toBe('Quillfeather Systems');
  expect(counts).toEqual([1]);
  expect(pool.isPending(transactionId)).toBe(true);
});
