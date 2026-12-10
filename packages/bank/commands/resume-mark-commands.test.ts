import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { editFactServer } from '@repo/bank/commands/edit-fact.server';
import { editRoleServer } from '@repo/bank/commands/edit-role.server';
import {
  addFact,
  addProject,
  addRole,
  editFact,
  editRole,
  factRecord,
  roleRecord,
} from '@repo/bank/contract/bank';
import { readBank } from '@repo/bank/repo/bank';
import { bankClient } from '@repo/bank/runtime/client';
import { BankTest } from '@repo/bank/testing/bank';
import { testActor } from '@repo/identity/testing/actor';
import { createPool } from '@repo/sync/runtime/pool';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

/*
 * The resume mark of a role and the tier of a fact: each one starts not
 * marked, an edit that names it sets it, and an edit of another field keeps it.
 */

const at = '2026-12-10T12:00:00.000Z';

test('a role keeps its resume mark and a fact its tier, through an add and an edit, and an edit of another field keeps them', async () => {
  const marks = await Effect.runPromise(
    Effect.gen(function* () {
      const ctx = { db: yield* Database, actor: testActor };
      const read = readBank(ctx.db, testActor.organizationId).pipe(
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
    }).pipe(Effect.provide(BankTest())),
  );
  expect(marks).toEqual([
    ['', ''],
    ['concurrent', 'impact'],
    ['concurrent', 'impact'],
  ]);
});

test('the local change shows the resume mark and the tier at once, and an edit of another field keeps them', () => {
  const pool = createPool(bankClient.localChanges, bankClient.contract);
  const roleId = pool.runStamped(addRole, { employer: 'Synapse', resumeRole: 'early', at }).input
    ?.id;
  const role = () => pool.get(roleRecord, String(roleId))?.resumeRole;
  expect(role()).toBe('early');
  pool.run(editRole, { id: String(roleId), title: 'Engineer', at });
  expect(role()).toBe('early');
  pool.run(editRole, { id: String(roleId), resumeRole: 'omit', at });
  expect(role()).toBe('omit');
  const projectId = pool.runStamped(addProject, { roleId: String(roleId), name: 'Ads', at }).input
    ?.id;
  const factId = pool.runStamped(addFact, { projectId: String(projectId), text: 'One.', at }).input
    ?.id;
  const tier = () => pool.get(factRecord, String(factId))?.tier;
  expect(tier()).toBe('');
  pool.run(editFact, { id: String(factId), text: 'One.', tier: 'ops', at });
  expect(tier()).toBe('ops');
  pool.run(editFact, { id: String(factId), text: 'Two.', at });
  expect(tier()).toBe('ops');
});
