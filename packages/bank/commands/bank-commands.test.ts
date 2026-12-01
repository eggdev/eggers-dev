import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { deleteFactServer } from '@repo/bank/commands/delete-fact.server';
import { deleteProjectServer } from '@repo/bank/commands/delete-project.server';
import { deleteRoleServer } from '@repo/bank/commands/delete-role.server';
import { editFactServer } from '@repo/bank/commands/edit-fact.server';
import { editProjectServer } from '@repo/bank/commands/edit-project.server';
import { editRoleServer } from '@repo/bank/commands/edit-role.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import {
  addFact,
  addProject,
  addRole,
  deleteRole,
  editRole,
  factRecord,
  projectRecord,
  roleRecord,
} from '@repo/bank/contract/bank';
import { notAWebsite } from '@repo/bank/contract/checks';
import { bankTree } from '@repo/bank/contract/tree';
import { readBank } from '@repo/bank/repo/bank';
import { bankClient } from '@repo/bank/runtime/client';
import { BankTest } from '@repo/bank/testing/bank';
import { testActor } from '@repo/identity/testing/actor';
import type { Model, RecordRow } from '@repo/sync/contract/record';
import { createPool } from '@repo/sync/runtime/pool';
import { Database } from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect } from 'effect';

const at = '2026-11-21T12:00:00.000Z';

function server<A, E>(program: Effect.Effect<A, E, Database | Outbox | SyncGroups>) {
  return Effect.runPromise(program.pipe(Effect.provide(BankTest())));
}

const context = Effect.gen(function* () {
  return { db: yield* Database, actor: testActor };
});

/** A role with one project and two facts, as the server writes them. */
const seed = Effect.gen(function* () {
  const ctx = yield* context;
  yield* addRoleServer.run(
    { id: 'r1', employer: 'Quillfeather Systems', start: '2021-01', at },
    ctx,
  );
  yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Payments queue', at }, ctx);
  yield* addFactServer.run({ id: 'f1', projectId: 'p1', text: 'One.', at }, ctx);
  yield* addFactServer.run({ id: 'f2', projectId: 'p1', text: 'Two.', at }, ctx);
  return ctx;
});

test('the local changes add a role, a project and a fact, and the new IDs come back to the screen', () => {
  const pool = createPool(bankClient.localChanges, bankClient.contract);
  const roleId = pool.runStamped(addRole, { employer: 'Quillfeather Systems', at }).input?.id ?? '';
  const projectId =
    pool.runStamped(addProject, { roleId, name: 'Payments queue', at }).input?.id ?? '';
  pool.run(addFact, { projectId, text: 'Failed payments fell to 0.6%.', at });
  pool.run(editRole, { id: roleId, title: 'Staff engineer', at });
  expect(pool.get(roleRecord, roleId)).toMatchObject({
    employer: 'Quillfeather Systems',
    title: 'Staff engineer',
    start: '',
    end: '',
    private: false,
  });
  expect(pool.get(projectRecord, projectId)).toMatchObject({ roleId, name: 'Payments queue' });
  const all = <Row extends RecordRow>(model: Model<Row>) =>
    pool.ids(model).flatMap((id) => pool.get(model, id) ?? []);
  expect(all(factRecord).map((item) => item.text)).toEqual(['Failed payments fell to 0.6%.']);
  // A delete removes the role at once. Its project stays until the server deletes it, and the tree leaves it out.
  pool.run(deleteRole, { id: roleId });
  const tree = bankTree(all(roleRecord), all(projectRecord), all(factRecord));
  expect(tree.roles).toEqual([]);
  expect(tree.outside).toEqual([]);
});

test('deleting a role deletes its projects and their facts, and tells each client', async () => {
  const [changes, left] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      yield* addRoleServer.run({ id: 'r2', employer: 'Brambleworks', at }, ctx);
      yield* addProjectServer.run({ id: 'p2', roleId: 'r2', name: 'Build cache', at }, ctx);
      const removed = yield* deleteRoleServer.run({ id: 'r1' }, ctx);
      return [removed, yield* readBank(ctx.db, testActor.organizationId)];
    }),
  );
  expect(
    changes.map((change) => `${change.action} ${change.model} ${change.id}`).toSorted(),
  ).toEqual(['delete Fact f1', 'delete Fact f2', 'delete Project p1', 'delete Role r1']);
  expect(left.roles.map((item) => item.id)).toEqual(['r2']);
  expect(left.projects.map((item) => item.id)).toEqual(['p2']);
  expect(left.facts).toEqual([]);
});

test('deleting a project deletes its facts, and a second delete changes nothing', async () => {
  const [first, second, left] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      const removed = yield* deleteProjectServer.run({ id: 'p1' }, ctx);
      const again = yield* deleteProjectServer.run({ id: 'p1' }, ctx);
      return [removed, again, yield* readBank(ctx.db, testActor.organizationId)];
    }),
  );
  expect(first).toHaveLength(3);
  expect(second).toEqual([]);
  expect(left.roles).toHaveLength(1);
  expect(left.projects).toEqual([]);
  expect(left.facts).toEqual([]);
});

test('edits change only the fields they name, and a fact deletes alone', async () => {
  const left = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      yield* editRoleServer.run({ id: 'r1', title: 'Staff engineer', at }, ctx);
      yield* editProjectServer.run({ id: 'p1', learning: 'Keep a fallback.', at }, ctx);
      yield* editProjectServer.run({ id: 'p1', roleId: '', at }, ctx);
      yield* editFactServer.run({ id: 'f1', text: 'One, fixed.', at }, ctx);
      yield* deleteFactServer.run({ id: 'f2' }, ctx);
      return yield* readBank(ctx.db, testActor.organizationId);
    }),
  );
  expect(left.roles[0]).toMatchObject({
    employer: 'Quillfeather Systems',
    title: 'Staff engineer',
    start: '2021-01',
  });
  expect(left.projects[0]).toMatchObject({
    name: 'Payments queue',
    learning: 'Keep a fallback.',
    roleId: '',
  });
  expect(left.facts.map((item) => item.text)).toEqual(['One, fixed.']);
});

test('the server refuses an end before the start, even when two edits set them one at a time', async () => {
  const [refused, stored] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      const failure = yield* editRoleServer
        .run({ id: 'r1', end: '2020-06', at }, ctx)
        .pipe(Effect.flip);
      return [failure, yield* readBank(ctx.db, testActor.organizationId)];
    }),
  );
  expect(refused).toMatchObject({
    code: 'invalid-value',
    reason: 'The end comes before the start. Choose an end on or after the start.',
  });
  expect(stored.roles[0]?.end).toBe('');
});

test('a project or a fact needs a parent that exists, in the same organization', async () => {
  const [project, fact, move] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      const other = { ...ctx, actor: { ...testActor, organizationId: 'org-other' } };
      return [
        yield* addProjectServer.run({ id: 'p9', roleId: 'r1', at }, other).pipe(Effect.flip),
        yield* addFactServer.run({ id: 'f9', projectId: 'gone', at }, ctx).pipe(Effect.flip),
        yield* editProjectServer.run({ id: 'p1', roleId: 'gone', at }, ctx).pipe(Effect.flip),
      ];
    }),
  );
  expect(project).toMatchObject({ code: 'not-found' });
  expect(fact).toMatchObject({ code: 'not-found' });
  expect(move).toMatchObject({ code: 'not-found' });
});

test('the private mark sets one record, and an unknown record is refused', async () => {
  const [stored, refused] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      yield* markPrivateServer.run({ record: 'project', id: 'p1', private: true, at }, ctx);
      yield* markPrivateServer.run({ record: 'fact', id: 'f2', private: true, at }, ctx);
      yield* markPrivateServer.run({ record: 'fact', id: 'f2', private: false, at }, ctx);
      const failure = yield* markPrivateServer
        .run({ record: 'role', id: 'gone', private: true, at }, ctx)
        .pipe(Effect.flip);
      return [yield* readBank(ctx.db, testActor.organizationId), failure];
    }),
  );
  expect(stored.projects[0]?.private).toBe(true);
  expect(stored.facts.map((item) => item.private)).toEqual([false, false]);
  expect(stored.roles[0]?.private).toBe(false);
  expect(refused).toMatchObject({ code: 'not-found' });
});

test('a role saves its website as an origin, an edit can change it, and an empty one clears it', async () => {
  const [added, changed, kept, cleared] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      const read = () =>
        readBank(ctx.db, testActor.organizationId).pipe(
          Effect.map((bank) => bank.roles[0]?.website),
        );
      yield* addRoleServer.run({ id: 'r1', employer: 'NBA', website: 'NBA.com', at }, ctx);
      const first = yield* read();
      yield* editRoleServer.run(
        { id: 'r1', website: 'https://careers.nba.com/jobs/12?ref=x', at },
        ctx,
      );
      const second = yield* read();
      yield* editRoleServer.run({ id: 'r1', title: 'Engineer', at }, ctx);
      const third = yield* read();
      yield* editRoleServer.run({ id: 'r1', website: '', at }, ctx);
      return [first, second, third, yield* read()];
    }),
  );
  expect(added).toBe('https://nba.com');
  expect(changed).toBe('https://careers.nba.com');
  expect(kept).toBe('https://careers.nba.com');
  expect(cleared).toBe('');
});

test('the server refuses a website that is not one, and keeps the stored one', async () => {
  const [onAdd, onEdit, stored] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      yield* editRoleServer.run({ id: 'r1', website: 'quillfeather.example', at }, ctx);
      return [
        yield* addRoleServer
          .run({ id: 'r2', website: 'mailto:me@nba.com', at }, ctx)
          .pipe(Effect.flip),
        yield* editRoleServer.run({ id: 'r1', website: 'localhost', at }, ctx).pipe(Effect.flip),
        yield* readBank(ctx.db, testActor.organizationId),
      ];
    }),
  );
  expect(onAdd).toMatchObject({ code: 'invalid-value', reason: notAWebsite });
  expect(onEdit).toMatchObject({ code: 'invalid-value', reason: notAWebsite });
  expect(stored.roles.map((item) => [item.id, item.website])).toEqual([
    ['r1', 'https://quillfeather.example'],
  ]);
});

test('the local change shows the website at once, an edit of another field keeps it, and an empty one clears it', () => {
  const pool = createPool(bankClient.localChanges, bankClient.contract);
  const roleId = pool.runStamped(addRole, { website: 'https://nba.com', at }).input?.id ?? '';
  expect(pool.get(roleRecord, roleId)?.website).toBe('https://nba.com');
  pool.run(editRole, { id: roleId, employer: 'NBA', at });
  expect(pool.get(roleRecord, roleId)?.website).toBe('https://nba.com');
  pool.run(editRole, { id: roleId, website: '', at });
  expect(pool.get(roleRecord, roleId)?.website).toBe('');
});
