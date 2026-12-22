import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { editFactServer } from '@repo/bank/commands/edit-fact.server';
import { editRoleServer } from '@repo/bank/commands/edit-role.server';
import * as Bank from '@repo/bank/contract/bank';
import * as BankRepo from '@repo/bank/repo/bank';
import { bankClient } from '@repo/bank/runtime/client';
import * as BankTesting from '@repo/bank/testing/bank';
import { runWithInput } from '@repo/bank/testing/client';
import * as ActorTesting from '@repo/identity/testing/actor';
import * as Pool from '@repo/sync/runtime/pool';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

/*
 * The resume mark of a role and the tier of a fact: each one starts not
 * marked, an edit that names it sets it, and an edit of another field keeps it.
 */

const at = '2026-12-10T12:00:00.000Z';

test('a role keeps its resume mark and a fact its tier, through an add and an edit, and an edit of another field keeps them', async () => {
  const marks = await Effect.runPromise(
    Effect.gen(function* () {
      const ctx = { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
      const read = BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId).pipe(
        Effect.map((bank) => [bank.roles[0]?.resumeRole, bank.facts[0]?.tier]),
      );
      yield* addRoleServer.run({ id: 'r1', employer: 'OpenSlate', at }, ctx);
      yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Ads', at }, ctx);
      yield* addFactServer.run({ id: 'f1', projectId: 'p1', text: 'One.', at }, ctx);
      const added = yield* read;
      yield* editRoleServer.run({ id: 'r1', resumeRole: 'concurrent', at }, ctx);
      yield* editFactServer.run({ id: 'f1', text: 'One.', tier: 'impact', at }, ctx);
      const edited = yield* read;
      yield* editRoleServer.run({ id: 'r1', title: 'Engineer', at }, ctx);
      yield* editFactServer.run({ id: 'f1', text: 'One again.', at }, ctx);
      return [added, edited, yield* read];
    }).pipe(Effect.provide(BankTesting.BankTest())),
  );
  expect(marks).toEqual([
    ['', ''],
    ['concurrent', 'impact'],
    ['concurrent', 'impact'],
  ]);
});

test('the local change shows the resume mark and the tier at once, and an edit of another field keeps them', () => {
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  const roleId = runWithInput(pool, Bank.addRole, { employer: 'Synapse', resumeRole: 'early', at })
    .input?.id;
  const role = () => pool.get(Bank.roleRecord, String(roleId))?.resumeRole;
  expect(role()).toBe('early');
  pool.run(Bank.editRole, { id: String(roleId), title: 'Engineer', at });
  expect(role()).toBe('early');
  pool.run(Bank.editRole, { id: String(roleId), resumeRole: 'omit', at });
  expect(role()).toBe('omit');
  const projectId = runWithInput(pool, Bank.addProject, { roleId: String(roleId), name: 'Ads', at })
    .input?.id;
  const factId = runWithInput(pool, Bank.addFact, {
    projectId: String(projectId),
    text: 'One.',
    at,
  }).input?.id;
  const tier = () => pool.get(Bank.factRecord, String(factId))?.tier;
  expect(tier()).toBe('');
  pool.run(Bank.editFact, { id: String(factId), text: 'One.', tier: 'ops', at });
  expect(tier()).toBe('ops');
  pool.run(Bank.editFact, { id: String(factId), text: 'Two.', at });
  expect(tier()).toBe('ops');
});
