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
import * as Bank from '@repo/bank/contract/bank';
import type { Role } from '@repo/bank/contract/bank';
import * as Checks from '@repo/bank/contract/checks';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Tree from '@repo/bank/contract/tree';
import * as BankRepo from '@repo/bank/repo/bank';
import { bankClient } from '@repo/bank/runtime/client';
import * as BankTesting from '@repo/bank/testing/bank';
import { runWithInput } from '@repo/bank/testing/client';
import * as ActorTesting from '@repo/identity/testing/actor';
import type { Model, RecordRow } from '@repo/sync/contract/record';
import * as Pool from '@repo/sync/runtime/pool';
import * as SyncDb from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect } from 'effect';

const at = '2026-11-21T12:00:00.000Z';

function server<A, E>(program: Effect.Effect<A, E, SyncDb.Database | Outbox | SyncGroups>) {
  return Effect.runPromise(program.pipe(Effect.provide(BankTesting.BankTest())));
}

const context = Effect.gen(function* () {
  return { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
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

test('the local changes add a role, a project and a fact, and the queued inputs include the generated record IDs', () => {
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  const roleId =
    runWithInput(pool, Bank.addRole, { employer: 'Quillfeather Systems', at }).input?.id ?? '';
  const projectId =
    runWithInput(pool, Bank.addProject, { roleId, name: 'Payments queue', at }).input?.id ?? '';
  pool.run(Bank.addFact, { projectId, text: 'Failed payments fell to 0.6%.', at });
  pool.run(Bank.editRole, { id: roleId, title: 'Staff engineer', at });
  expect(pool.get(Bank.roleRecord, roleId)).toMatchObject({
    employer: 'Quillfeather Systems',
    title: 'Staff engineer',
    start: '',
    end: '',
    private: false,
  });
  expect(pool.get(Bank.projectRecord, projectId)).toMatchObject({ roleId, name: 'Payments queue' });
  const all = <Row extends RecordRow>(model: Model<Row>) =>
    pool.ids(model).flatMap((id) => pool.get(model, id) ?? []);
  expect(all(Bank.factRecord).map((item) => item.text)).toEqual(['Failed payments fell to 0.6%.']);
  // A delete removes the role at once. Its project stays until the server deletes it, and the tree leaves it out.
  pool.run(Bank.deleteRole, { id: roleId });
  const tree = Tree.bankTree(all(Bank.roleRecord), all(Bank.projectRecord), all(Bank.factRecord));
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
      return [removed, yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId)];
    }),
  );
  expect(
    changes.map((change) => `${change.action} ${change.model} ${change.id}`).toSorted(),
  ).toEqual(['delete Fact f1', 'delete Fact f2', 'delete Project p1', 'delete Role r1']);
  expect(left.roles.map((item) => item.id)).toEqual(['r2']);
  expect(left.projects.map((item) => item.id)).toEqual(['p2']);
  expect(left.facts).toEqual([]);
});

test('deleting a role cascades across more projects than the SQLite parameter budget', async () => {
  const projectCount = 105;
  const [changes, left] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* addRoleServer.run({ id: 'r1', employer: 'Quillfeather Systems', at }, ctx);
      for (let index = 0; index < projectCount; index += 1) {
        const id = `project-${String(index)}`;
        yield* addProjectServer.run({ id, roleId: 'r1', at }, ctx);
        yield* addFactServer.run(
          { id: `fact-${String(index)}`, projectId: id, text: 'One.', at },
          ctx,
        );
      }
      const removed = yield* deleteRoleServer.run({ id: 'r1' }, ctx);
      const bank = yield* BankRepo.readBank(ctx.db, ctx.actor.organizationId);
      return [removed, bank] as const;
    }),
  );
  expect(changes.filter((change) => change.model === 'Project')).toHaveLength(projectCount);
  expect(changes.filter((change) => change.model === 'Fact')).toHaveLength(projectCount);
  expect(left.projects).toEqual([]);
  expect(left.facts).toEqual([]);
});

test('deleting a project deletes its facts, and a second delete changes nothing', async () => {
  const [first, second, left] = await server(
    Effect.gen(function* () {
      const ctx = yield* seed;
      const removed = yield* deleteProjectServer.run({ id: 'p1' }, ctx);
      const again = yield* deleteProjectServer.run({ id: 'p1' }, ctx);
      return [
        removed,
        again,
        yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId),
      ];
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
      return yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId);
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
      return [failure, yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId)];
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
      const other = { ...ctx, actor: { ...ActorTesting.testActor, organizationId: 'org-other' } };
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
      return [yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId), failure];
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
        BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId).pipe(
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
        yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId),
      ];
    }),
  );
  expect(onAdd).toMatchObject({ code: 'invalid-value', reason: Checks.notAWebsite });
  expect(onEdit).toMatchObject({ code: 'invalid-value', reason: Checks.notAWebsite });
  expect(stored.roles.map((item) => [item.id, item.website])).toEqual([
    ['r1', 'https://quillfeather.example'],
  ]);
});

test('the local change shows the website at once, an edit of another field keeps it, and an empty one clears it', () => {
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  const roleId =
    runWithInput(pool, Bank.addRole, { website: 'https://nba.com', at }).input?.id ?? '';
  expect(pool.get(Bank.roleRecord, roleId)?.website).toBe('https://nba.com');
  pool.run(Bank.editRole, { id: roleId, employer: 'NBA', at });
  expect(pool.get(Bank.roleRecord, roleId)?.website).toBe('https://nba.com');
  pool.run(Bank.editRole, { id: roleId, website: '', at });
  expect(pool.get(Bank.roleRecord, roleId)?.website).toBe('');
});

test('a role saves its kind: a job by default, a side project when asked, and an edit turns it either way', async () => {
  const [job, side, turned, kept, back] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      const kindOf = (id: string) =>
        BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId).pipe(
          Effect.map((bank) => bank.roles.find((item) => item.id === id)?.kind),
        );
      yield* addRoleServer.run({ id: 'r1', employer: 'Quillfeather Systems', at }, ctx);
      yield* addRoleServer.run(
        { id: 's1', kind: 'side', employer: 'Basketball', title: 'Creator', at },
        ctx,
      );
      const first = [yield* kindOf('r1'), yield* kindOf('s1')];
      yield* editRoleServer.run({ id: 'r1', kind: 'side', at }, ctx);
      const third = yield* kindOf('r1');
      yield* editRoleServer.run({ id: 'r1', title: 'Engineer', at }, ctx);
      const fourth = yield* kindOf('r1');
      yield* editRoleServer.run({ id: 'r1', kind: 'job', at }, ctx);
      return [...first, third, fourth, yield* kindOf('r1')];
    }),
  );
  expect([job, side, turned, kept, back]).toEqual(['job', 'side', 'side', 'side', 'job']);
});

test('the local change shows the kind at once, and a role saved before kinds stays a job on an edit', () => {
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  const sideId = runWithInput(pool, Bank.addRole, { kind: 'side', employer: 'Basketball', at })
    .input?.id;
  expect(pool.get(Bank.roleRecord, sideId ?? '')?.kind).toBe('side');
  pool.run(Bank.editRole, { id: sideId ?? '', title: 'Creator', at });
  expect(pool.get(Bank.roleRecord, sideId ?? '')?.kind).toBe('side');
  const jobId = runWithInput(pool, Bank.addRole, { employer: 'Quillfeather Systems', at }).input
    ?.id;
  expect(pool.get(Bank.roleRecord, jobId ?? '')?.kind).toBe('job');
  pool.run(Bank.editRole, { id: jobId ?? '', kind: 'side', at });
  expect(pool.get(Bank.roleRecord, jobId ?? '')?.kind).toBe('side');
  // A record that a device saved before kinds has none, and reads as a job.
  const older: Role = {
    id: 'r-old',
    employer: 'Quillfeather Systems',
    title: '',
    start: '',
    end: '',
    private: false,
    createdAt: at,
    updatedAt: at,
  };
  expect(RoleKind.roleKindOf(older)).toBe('job');
  expect(RoleKind.isSideRole(older)).toBe(false);
  expect(RoleKind.roleKindOf({ kind: null })).toBe('job');
});

test('a side project keeps its whole link on the server, through an add and an edit, and a job keeps only the origin', async () => {
  const store = 'https://apps.apple.com/us/app/orbit/id123456?l=en&mt=8';
  const [added, edited, asJob, refused] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      const websiteOf = (id: string) =>
        BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId).pipe(
          Effect.map((bank) => bank.roles.find((item) => item.id === id)?.website),
        );
      yield* addRoleServer.run(
        { id: 's1', kind: 'side', employer: 'Orbit', website: store, at },
        ctx,
      );
      const first = yield* websiteOf('s1');
      yield* editRoleServer.run({ id: 's1', website: 'orbit.example/beta?ref=bank', at }, ctx);
      const second = yield* websiteOf('s1');
      yield* editRoleServer.run({ id: 's1', kind: 'job', at }, ctx);
      const third = yield* websiteOf('s1');
      const flip = yield* addRoleServer
        .run({ id: 's2', kind: 'side', website: 'not a link', at }, ctx)
        .pipe(Effect.flip);
      return [first, second, third, flip];
    }),
  );
  expect(added).toBe(store);
  expect(edited).toBe('https://orbit.example/beta?ref=bank');
  // Turned into a job, it keeps only the employer's origin.
  expect(asJob).toBe('https://orbit.example');
  expect(refused).toMatchObject({ code: 'invalid-value', reason: Checks.notASideLink });
});

test('the server refuses a side link that grows past the limit with https:// before it, on an add and an edit', async () => {
  const bare = `orbit.example/${'a'.repeat(486)}`;
  const reason = 'The website has 508 characters with https:// before it. It takes at most 500.';
  const [onAdd, onEdit, kept] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      const add = yield* addRoleServer
        .run({ id: 's1', kind: 'side', employer: 'Orbit', website: bare, at }, ctx)
        .pipe(Effect.flip);
      yield* addRoleServer.run(
        { id: 's2', kind: 'side', employer: 'Orbit', website: 'orbit.example', at },
        ctx,
      );
      const edit = yield* editRoleServer
        .run({ id: 's2', website: bare, at }, ctx)
        .pipe(Effect.flip);
      const bank = yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId);
      return [add, edit, bank.roles.find((item) => item.id === 's2')?.website];
    }),
  );
  expect(onAdd).toMatchObject({ code: 'invalid-value', reason });
  expect(onEdit).toMatchObject({ code: 'invalid-value', reason });
  expect(kept).toBe('https://orbit.example');
});
