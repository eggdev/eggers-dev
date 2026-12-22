import { expect, test } from 'bun:test';

import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { confirmTechnologyServer } from '@repo/bank/commands/confirm-technology.server';
import { deleteProjectServer } from '@repo/bank/commands/delete-project.server';
import { deleteRoleServer } from '@repo/bank/commands/delete-role.server';
import { dismissTechnologyServer } from '@repo/bank/commands/dismiss-technology.server';
import { editProjectServer } from '@repo/bank/commands/edit-project.server';
import { removeTechnologyServer } from '@repo/bank/commands/remove-technology.server';
import * as Bank from '@repo/bank/contract/bank';
import * as Technologies from '@repo/bank/contract/technologies';
import * as TechnologyCommands from '@repo/bank/contract/technology-commands';
import * as BankRepo from '@repo/bank/repo/bank';
import { bankClient } from '@repo/bank/runtime/client';
import * as BankTesting from '@repo/bank/testing/bank';
import { runWithInput } from '@repo/bank/testing/client';
import * as ActorTesting from '@repo/identity/testing/actor';
import * as Pool from '@repo/sync/runtime/pool';
import * as SyncDb from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect } from 'effect';

const at = '2026-11-21T12:00:00.000Z';
const org = ActorTesting.testActor.organizationId;

function server<A, E>(program: Effect.Effect<A, E, SyncDb.Database | Outbox | SyncGroups>) {
  return Effect.runPromise(program.pipe(Effect.provide(BankTesting.BankTest())));
}

/** A role with one project whose text names Next.js and Postgres, which the server found. */
const seed = Effect.gen(function* () {
  const ctx = { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
  yield* addRoleServer.run({ id: 'r1', employer: 'Quillfeather Systems', at }, ctx);
  const context = 'Rebuilt the storefront on Next.js, with Postgres for orders.';
  yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Storefront', context, at }, ctx);
  yield* BankTesting.suggestTechnologies(
    ctx.db,
    org,
    'p1',
    Technologies.findTechnologies([context]),
    new Date(at),
  );
  return ctx;
});

const technologies = (db: SyncDb.Database['Service']) =>
  BankRepo.readBank(db, org).pipe(
    Effect.map((bank) =>
      bank.technologies.map((item) => `${item.key} ${item.status} ${item.source}`).toSorted(),
    ),
  );

test('the owner adds a technology as confirmed, by its catalog name, or as typed when the catalog lacks it', async () => {
  const bank = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      yield* addTechnologyServer.run(
        { projectId: 'p1', key: 'cloudflare-workers', name: 'cf workers', at },
        ctx,
      );
      yield* addTechnologyServer.run(
        { projectId: 'p1', key: 'temporalcloud', name: 'Temporal Cloud', at },
        ctx,
      );
      return yield* BankRepo.readBank(ctx.db, org);
    }),
  );
  const added = bank.technologies.filter((item) => item.source === 'owner');
  expect(added.map((item) => [item.id, item.name, item.status, item.evidence])).toEqual([
    ['p1:cloudflare-workers', 'Cloudflare Workers', 'confirmed', ''],
    ['p1:temporalcloud', 'Temporal Cloud', 'confirmed', ''],
  ]);
});

test('the server refuses a key that is not the key of the name, a name of no letter, and a project that is gone', async () => {
  const [wrongKey, noLetter, gone, left] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      const add = (input: { projectId: string; key: string; name: string }) =>
        addTechnologyServer.run({ ...input, at }, ctx).pipe(Effect.flip);
      return [
        yield* add({ projectId: 'p1', key: 'react', name: 'Next.js' }),
        yield* add({ projectId: 'p1', key: '', name: '—' }),
        yield* add({ projectId: 'gone', key: 'react', name: 'React' }),
        yield* technologies(ctx.db),
      ];
    }),
  );
  expect(wrongKey).toMatchObject({ code: 'invalid-value' });
  expect(noLetter).toMatchObject({ code: 'invalid-value' });
  expect(gone).toMatchObject({ code: 'not-found' });
  expect(left).toEqual(['nextjs suggested found', 'postgresql suggested found']);
});

test('a suggestion is confirmed or dismissed, a confirmed one is removed as dismissed, and no other move happens', async () => {
  const [moves, final] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      const nextjs = Bank.technologyIdOf('p1', 'nextjs');
      const postgres = Bank.technologyIdOf('p1', 'postgresql');
      const counts = [
        (yield* confirmTechnologyServer.run({ id: nextjs, at }, ctx)).length,
        (yield* dismissTechnologyServer.run({ id: nextjs, at }, ctx)).length,
        (yield* dismissTechnologyServer.run({ id: postgres, at }, ctx)).length,
        (yield* confirmTechnologyServer.run({ id: postgres, at }, ctx)).length,
        (yield* removeTechnologyServer.run({ id: postgres, at }, ctx)).length,
        (yield* removeTechnologyServer.run({ id: nextjs, at }, ctx)).length,
        (yield* confirmTechnologyServer.run({ id: 'p1:gone', at }, ctx)).length,
      ];
      return [counts, yield* technologies(ctx.db)];
    }),
  );
  // A confirm, then a dismiss that a confirmed one ignores; a dismiss, then a confirm that a dismissed one ignores, and so on.
  expect(moves).toEqual([1, 0, 1, 0, 0, 1, 0]);
  expect(final).toEqual(['nextjs dismissed found', 'postgresql dismissed found']);
});

test('the owner may add a dismissed technology again, and it keeps its passage', async () => {
  const stored = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      yield* dismissTechnologyServer.run({ id: Bank.technologyIdOf('p1', 'nextjs'), at }, ctx);
      yield* addTechnologyServer.run({ projectId: 'p1', key: 'nextjs', name: 'next js', at }, ctx);
      return yield* BankRepo.readBank(ctx.db, org);
    }),
  );
  expect(stored.technologies.find((item) => item.key === 'nextjs')).toMatchObject({
    name: 'Next.js',
    status: 'confirmed',
    source: 'owner',
    evidence: 'Rebuilt the storefront on Next.js, with Postgres for orders.',
  });
});

const named = (changes: ReadonlyArray<{ action: string; model: string; id: string }>) =>
  changes.map((change) => `${change.action} ${change.model} ${change.id}`).toSorted();

test('deleting a project or a role deletes the technologies of its projects, and tells each client', async () => {
  const [project, role, left] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      yield* addProjectServer.run({ id: 'p2', roleId: 'r1', name: 'Search', at }, ctx);
      yield* addTechnologyServer.run(
        { projectId: 'p2', key: 'elasticsearch', name: 'Elasticsearch', at },
        ctx,
      );
      const removed = yield* deleteProjectServer.run({ id: 'p1' }, ctx);
      const roleRemoved = yield* deleteRoleServer.run({ id: 'r1' }, ctx);
      return [removed, roleRemoved, yield* BankRepo.readBank(ctx.db, org)];
    }),
  );
  expect(named(project)).toEqual([
    'delete Project p1',
    'delete ProjectTechnology p1:nextjs',
    'delete ProjectTechnology p1:postgresql',
  ]);
  expect(named(role)).toEqual([
    'delete Project p2',
    'delete ProjectTechnology p2:elasticsearch',
    'delete Role r1',
  ]);
  expect(left.technologies).toEqual([]);
});

test('the switch "Actively working on" starts off, and an edit of another field keeps it', async () => {
  const states = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      const active = () =>
        BankRepo.readBank(ctx.db, org).pipe(Effect.map((bank) => bank.projects[0]?.active));
      const first = yield* active();
      yield* editProjectServer.run({ id: 'p1', active: true, at }, ctx);
      const second = yield* active();
      yield* editProjectServer.run({ id: 'p1', name: 'Shop', at }, ctx);
      const third = yield* active();
      yield* editProjectServer.run({ id: 'p1', active: false, at }, ctx);
      return [first, second, third, yield* active()];
    }),
  );
  expect(states).toEqual([false, true, true, false]);
});

test('the local changes show a technology and the switch at once, and move a technology as the server does', () => {
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  const projectId =
    runWithInput(pool, Bank.addProject, { roleId: '', name: 'Storefront', at }).input?.id ?? '';
  expect(pool.get(Bank.projectRecord, projectId)?.active).toBe(false);
  pool.run(Bank.editProject, { id: projectId, active: true, at });
  pool.run(Bank.editProject, { id: projectId, name: 'Shop', at });
  expect(pool.get(Bank.projectRecord, projectId)?.active).toBe(true);
  pool.run(TechnologyCommands.addTechnology, { projectId, key: 'nextjs', name: 'Next.js', at });
  const id = Bank.technologyIdOf(projectId, 'nextjs');
  expect(pool.get(Bank.technologyRecord, id)).toMatchObject({
    name: 'Next.js',
    status: 'confirmed',
    source: 'owner',
  });
  pool.run(TechnologyCommands.dismissTechnology, { id, at });
  pool.run(TechnologyCommands.confirmTechnology, { id, at });
  expect(pool.get(Bank.technologyRecord, id)?.status).toBe('confirmed');
  pool.run(TechnologyCommands.removeTechnology, { id, at });
  expect(pool.get(Bank.technologyRecord, id)?.status).toBe('dismissed');
  pool.run(TechnologyCommands.confirmTechnology, { id, at });
  expect(pool.get(Bank.technologyRecord, id)?.status).toBe('dismissed');
});
