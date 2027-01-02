import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import * as Bank from '@repo/bank/contract/bank';
import * as ImportPlan from '@repo/bank/contract/import-plan';
import * as ImportSteps from '@repo/bank/contract/import-steps';
import type { ImportStep } from '@repo/bank/contract/import-steps';
import * as PublicBank from '@repo/bank/contract/public';
import * as Tree from '@repo/bank/contract/tree';
import * as BankRepo from '@repo/bank/repo/bank';
import { bankClient } from '@repo/bank/runtime/client';
import * as BankTesting from '@repo/bank/testing/bank';
import { runWithInput } from '@repo/bank/testing/client';
import * as ImportTesting from '@repo/bank/testing/import';
import * as Import from '@repo/bank/ui/import';
import * as ActorTesting from '@repo/identity/testing/actor';
import type { Model, RecordRow } from '@repo/sync/contract/record';
import * as Pool from '@repo/sync/runtime/pool';
import * as SyncDb from '@repo/sync/service/database';
import * as Client from '@repo/sync/ui/client';
import { Effect } from 'effect';
import { TestClock } from 'effect/testing';

/*
 * The steps of an import run through the bank's own commands, on the device
 * and on the server, with one time stamped on every record. The facts and
 * the projects still keep the order of the block.
 */

const at = '2026-12-02T09:00:00.000Z';

/** A block with two projects of several facts each, so an order by ID alone would show. */
const block = ImportTesting.blockOf(
  JSON.stringify({
    ...ImportTesting.minedBlock,
    projects: [
      {
        name: 'Route planner rewrite',
        private: false,
        technologies: ['Postgres', 'Kafka'],
        facts: ['One.', 'Two.', 'Three.', 'Four.', 'Five.'].map((text) => ({ text })),
      },
      {
        name: 'Courier app',
        private: true,
        facts: [{ text: 'Six.' }, { text: 'Seven.', private: true }, { text: 'Eight.' }],
      },
    ],
  }),
);

const preview = ImportPlan.previewImport(block, Tree.bankTree([], [], []), { kind: 'bank' });

/** The steps of the block, as an Add whose first record took the ID `base`. */
function stepsOfTheBlock(base: string): ReadonlyArray<ImportStep> {
  return ImportSteps.importSteps(preview, ImportPlan.defaultTicks(preview), base);
}

/** Each project's name with its facts, in the order of the tree. */
const shape = (tree: ReturnType<typeof Tree.bankTree>) =>
  Tree.projectsIn(tree).map((node) => [node.project.name, node.facts.map((fact) => fact.text)]);

const expected = [
  ['Route planner rewrite', ['One.', 'Two.', 'Three.', 'Four.', 'Five.']],
  ['Courier app', ['Six.', 'Seven.', 'Eight.']],
];

test('on the device, an import shows at once in the order of the block', async () => {
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  const { failed } = await Effect.runPromise(
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse(at));
      return yield* Import.addBankImport(preview, ImportPlan.defaultTicks(preview));
    }).pipe(Effect.provide(TestClock.layer()), Effect.provide(Client.ClientSync.layer(pool))),
  );
  expect([...failed]).toEqual([]);
  const all = <Row extends RecordRow>(model: Model<Row>) =>
    pool.ids(model).flatMap((id) => pool.get(model, id) ?? []);
  const tree = Tree.bankTree(all(Bank.roleRecord), all(Bank.projectRecord), all(Bank.factRecord));
  expect(tree.roles.map((node) => node.role.employer)).toEqual(['Quillby']);
  expect(shape(tree)).toEqual(expected);
});

test('on the server, every command takes the import, private items are private, and technologies are confirmed', async () => {
  // The ID that the pool made for the first record: any UUID.
  const steps = stepsOfTheBlock('0f8e2b7c-5d41-4c1e-9a3b-2e6f7d8c9b10');
  const bank = await Effect.runPromise(
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse(at));
      const ctx = { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
      for (const step of steps) {
        if (step.kind === 'role') {
          yield* addRoleServer.run({ ...step.input, at }, ctx);
        } else if (step.kind === 'project') {
          yield* addProjectServer.run({ ...step.input, at }, ctx);
        } else if (step.kind === 'fact') {
          yield* addFactServer.run({ ...step.input, at }, ctx);
        } else if (step.kind === 'technology') {
          yield* addTechnologyServer.run({ ...step.input, at }, ctx);
        } else if (step.kind === 'education') {
          yield* addEducationServer.run({ ...step.input, at }, ctx);
        } else {
          yield* addCertificationServer.run({ ...step.input, at }, ctx);
        }
      }
      return yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId);
    }).pipe(Effect.provide(BankTesting.BankTest()), Effect.provide(TestClock.layer())),
  );
  // The server stamped one time on every record, so only the sorted IDs keep the order.
  expect(new Set(bank.facts.map((fact) => fact.createdAt)).size).toBe(1);
  const tree = Tree.bankTree(bank.roles, bank.projects, bank.facts);
  expect(shape(tree)).toEqual(expected);
  expect(tree.roles[0]?.role).toMatchObject({
    kind: 'job',
    employer: 'Quillby',
    legalName: 'Quillby, Inc.',
    website: 'https://www.quillby.example',
    standardTitle: 'Senior Software Engineer',
    start: '2019-04',
    end: '2022-08',
    private: false,
  });
  const courier = Tree.projectsIn(tree)[1];
  expect(courier?.project.private).toBe(true);
  expect(courier?.facts.map((fact) => fact.private)).toEqual([false, true, false]);
  expect(bank.technologies.map((item) => `${item.name} ${item.status} ${item.source}`)).toEqual(
    expect.arrayContaining(['PostgreSQL confirmed owner', 'Kafka confirmed owner']),
  );
  expect(bank.education.map((item) => item.school)).toEqual(['Fernwick University']);
  expect(bank.certifications).toMatchObject([
    { name: 'Cloud Architect', link: 'https://credly.example/badges/1', private: true },
  ]);
});

/** The public bank as `GET /public/bank` answers it, as JSON. */
const publicNow = Effect.gen(function* () {
  const bank = yield* BankRepo.readBank(
    yield* SyncDb.Database,
    ActorTesting.testActor.organizationId,
  );
  return JSON.stringify(
    PublicBank.publicBankOf(bank.roles, bank.projects, bank.facts, bank.technologies, bank),
  );
});

test('an item added with private true is never in the public bank, not even right after its add', async () => {
  const reads = await Effect.runPromise(
    Effect.gen(function* () {
      const ctx = { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
      const seen: string[] = [];
      yield* addRoleServer.run({ id: 'r1', employer: 'Hidden Role Co', private: true, at }, ctx);
      seen.push(yield* publicNow);
      yield* addProjectServer.run({ id: 'p0', roleId: '', name: 'Open project', at }, ctx);
      yield* addProjectServer.run(
        { id: 'p1', roleId: '', name: 'Hidden project', private: true, at },
        ctx,
      );
      seen.push(yield* publicNow);
      yield* addFactServer.run(
        { id: 'f1', projectId: 'p0', text: 'A hidden fact.', private: true, at },
        ctx,
      );
      seen.push(yield* publicNow);
      yield* addEducationServer.run({ id: 'e1', school: 'Hidden School', private: true, at }, ctx);
      seen.push(yield* publicNow);
      yield* addCertificationServer.run(
        { id: 'c1', name: 'Hidden Certificate', private: true, at },
        ctx,
      );
      seen.push(yield* publicNow);
      const bank = yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId);
      return { seen, bank };
    }).pipe(Effect.provide(BankTesting.BankTest())),
  );
  // Each read comes right after one add, the commit boundary where a later mark would have left a window.
  for (const read of reads.seen) {
    for (const hidden of [
      'Hidden Role Co',
      'Hidden project',
      'A hidden fact.',
      'Hidden School',
      'Hidden Certificate',
    ]) {
      expect(read).not.toContain(hidden);
    }
  }
  expect(reads.seen.at(-1)).toContain('Open project');
  expect(
    [
      ...reads.bank.roles,
      ...reads.bank.facts,
      ...reads.bank.education,
      ...reads.bank.certifications,
    ].every((item) => item.private),
  ).toBe(true);
  expect(reads.bank.projects.map((item) => [item.name, item.private])).toEqual(
    expect.arrayContaining([
      ['Open project', false],
      ['Hidden project', true],
    ]),
  );
});

test('an add that names no private mark, as each form sends it, writes a public record as before', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const ctx = { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
      yield* addRoleServer.run({ id: 'r1', employer: 'Open Role Co', at }, ctx);
      yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Open project', at }, ctx);
      yield* addFactServer.run({ id: 'f1', projectId: 'p1', text: 'An open fact.', at }, ctx);
      yield* addEducationServer.run({ id: 'e1', school: 'Open School', at }, ctx);
      yield* addCertificationServer.run({ id: 'c1', name: 'Open Certificate', at }, ctx);
      const bank = yield* BankRepo.readBank(ctx.db, ActorTesting.testActor.organizationId);
      return { bank, read: yield* publicNow };
    }).pipe(Effect.provide(BankTesting.BankTest())),
  );
  const { bank, read } = result;
  expect(
    [...bank.roles, ...bank.projects, ...bank.facts, ...bank.education, ...bank.certifications].map(
      (item) => item.private,
    ),
  ).toEqual([false, false, false, false, false]);
  for (const open of [
    'Open Role Co',
    'Open project',
    'An open fact.',
    'Open School',
    'Open Certificate',
  ]) {
    expect(read).toContain(open);
  }
  // On the device the same adds show as public at once.
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  const role = runWithInput(pool, Bank.addRole, { employer: 'Open Role Co', at }).input?.id ?? '';
  const hidden =
    runWithInput(pool, Bank.addRole, { employer: 'Hidden', private: true, at }).input?.id ?? '';
  expect(pool.get(Bank.roleRecord, role)?.private).toBe(false);
  expect(pool.get(Bank.roleRecord, hidden)?.private).toBe(true);
});

const makeFact = (id: string, projectId: string, text: string, createdAt: string) => ({
  id,
  projectId,
  text,
  tier: '' as const,
  private: false,
  createdAt,
  updatedAt: createdAt,
});

const makeRole = (id: string, start: string) => ({
  id,
  kind: 'job' as const,
  employer: id,
  website: '',
  title: 'Engineer',
  standardTitle: '',
  location: '',
  legalName: '',
  resumeRole: '' as const,
  start,
  end: '',
  private: false,
  createdAt: '2026-12-02T09:00:00.000Z',
  updatedAt: '2026-12-02T09:00:00.000Z',
});

const makeProject = (id: string, roleId: string, name: string, createdAt: string) => ({
  id,
  roleId,
  name,
  context: '',
  action: '',
  result: '',
  learning: '',
  teamSize: '',
  partners: '',
  reach: '',
  active: false,
  private: false,
  createdAt,
  updatedAt: createdAt,
});

test('records from one import UUID keep strict transitive block order across interleaved timestamps and all permutations', () => {
  // Cites packages/bank/contract/tree.ts:44 (Tree.sortByCreation maps each import group to a total-order key).
  const firstBase = '0f8e2b7c-5d41-4c1e-9a3b-2e6f7d8c9b10';
  const secondBase = '1a2b3c4d-5e6f-4789-8abc-0def12345678';
  const roleId = firstBase;
  const role = {
    id: roleId,
    kind: 'job' as const,
    employer: 'Quillby',
    website: '',
    title: 'Engineer',
    standardTitle: '',
    location: '',
    legalName: '',
    resumeRole: '' as const,
    start: '2019-04',
    end: '2022-08',
    private: false,
    createdAt: '2026-12-02T09:00:00.000Z',
    updatedAt: '2026-12-02T09:00:00.000Z',
  };
  const project = (id: string, name: string, createdAt: string) => ({
    id,
    roleId,
    name,
    context: '',
    action: '',
    result: '',
    learning: '',
    teamSize: '',
    partners: '',
    reach: '',
    active: false,
    private: false,
    createdAt,
    updatedAt: createdAt,
  });
  // Interleaved timestamps: A-001 at +48ms, B-001 at +24ms, A-004 at +0ms.
  // Group A's earliest timestamp is +0ms, so every input permutation yields [A-001, A-004, B-001].
  const pA1 = project(`${firstBase}-001`, 'Route planner rewrite', '2026-12-02T09:00:00.048Z');
  const pA4 = project(`${firstBase}-004`, 'Courier app', '2026-12-02T09:00:00.000Z');
  const pB1 = project(`${secondBase}-001`, 'Later import project', '2026-12-02T09:00:00.024Z');
  const facts = [
    makeFact(`${firstBase}-002`, `${firstBase}-001`, 'First fact.', '2026-12-02T09:00:05.000Z'),
    makeFact(`${firstBase}-003`, `${firstBase}-001`, 'Second fact.', '2026-12-02T09:00:00.000Z'),
  ];
  const permutations = [
    [pA1, pA4, pB1],
    [pA1, pB1, pA4],
    [pA4, pA1, pB1],
    [pA4, pB1, pA1],
    [pB1, pA1, pA4],
    [pB1, pA4, pA1],
  ];
  for (const ordered of permutations) {
    const tree = Tree.bankTree([role], ordered, facts);
    expect(shape(tree)).toEqual([
      ['Route planner rewrite', ['First fact.', 'Second fact.']],
      ['Courier app', []],
      ['Later import project', []],
    ]);
    const pub = PublicBank.publicBankOf([role], ordered, facts, [], {
      education: [],
      certifications: [],
    });
    expect(pub.roles[0]?.projects.map((item) => item.name)).toEqual([
      'Route planner rewrite',
      'Courier app',
      'Later import project',
    ]);
    expect(pub.roles[0]?.projects[0]?.facts).toEqual(['First fact.', 'Second fact.']);
  }
});

test('facts or projects in another parent never change sibling order inside a parent', () => {
  // Cites packages/bank/contract/tree.ts:95 (bankTree groups by parent before calling sortByCreation).
  const baseA = '0f8e2b7c-5d41-4c1e-9a3b-2e6f7d8c9b10';
  const baseB = '1a2b3c4d-5e6f-4789-8abc-0def12345678';
  const r1 = makeRole('role-1', '2024-01');
  const r2 = makeRole('role-2', '2022-01');
  const pP = makeProject(`${baseA}-001`, 'role-1', 'Project P', '2026-12-02T09:00:00.048Z');
  const pQ = makeProject(`${baseB}-001`, 'role-1', 'Project Q', '2026-12-02T09:00:00.024Z');
  const pOtherRole = makeProject(
    `${baseA}-003`,
    'role-2',
    'Other Role',
    '2026-12-02T09:00:00.000Z',
  );
  const factsP = [
    makeFact(`${baseA}-002`, pP.id, 'A-002', '2026-12-02T09:00:00.048Z'),
    makeFact(`${baseB}-001`, pP.id, 'B-001', '2026-12-02T09:00:00.024Z'),
  ];
  const factQ = makeFact(`${baseA}-003`, pQ.id, 'A-003', '2026-12-02T09:00:00.000Z');

  const withoutCross = Tree.bankTree([r1, r2], [pP, pQ], factsP);
  const withCross = Tree.bankTree([r1, r2], [pP, pQ, pOtherRole], [...factsP, factQ]);
  expect(withoutCross.roles[0]?.projects.map((n) => n.project.name)).toEqual([
    'Project Q',
    'Project P',
  ]);
  expect(withCross.roles[0]?.projects.map((n) => n.project.name)).toEqual([
    'Project Q',
    'Project P',
  ]);
  expect(
    withoutCross.roles[0]?.projects.find((n) => n.project.id === pP.id)?.facts.map((f) => f.text),
  ).toEqual(['B-001', 'A-002']);
  expect(
    withCross.roles[0]?.projects.find((n) => n.project.id === pP.id)?.facts.map((f) => f.text),
  ).toEqual(['B-001', 'A-002']);
});

test('multi-digit import suffixes sort numerically including base and arbitrary-precision values', () => {
  // Cites packages/bank/contract/tree.ts:28 (parseImportId uses bigint sequence ordering within a UUID group).
  const base = '2c3d4e5f-6a7b-4890-9cde-1f2a3b4c5d6e';
  const role = makeRole('role-seq', '2024-01');
  const project = makeProject('proj-seq', role.id, 'Long import', '2026-12-02T09:00:00.000Z');
  const expectedIds = [
    base,
    `${base}-001`,
    `${base}-999`,
    `${base}-1000`,
    `${base}-10000000000000000001`,
  ];
  const sameTime = expectedIds.map((id) =>
    makeFact(id, project.id, id, '2026-12-02T09:00:00.000Z'),
  );
  const interleaved = [
    makeFact(
      expectedIds[0] ?? base,
      project.id,
      expectedIds[0] ?? base,
      '2026-12-02T09:00:00.050Z',
    ),
    makeFact(
      expectedIds[1] ?? base,
      project.id,
      expectedIds[1] ?? base,
      '2026-12-02T09:00:00.020Z',
    ),
    makeFact(
      expectedIds[2] ?? base,
      project.id,
      expectedIds[2] ?? base,
      '2026-12-02T09:00:00.040Z',
    ),
    makeFact(
      expectedIds[3] ?? base,
      project.id,
      expectedIds[3] ?? base,
      '2026-12-02T09:00:00.000Z',
    ),
    makeFact(
      expectedIds[4] ?? base,
      project.id,
      expectedIds[4] ?? base,
      '2026-12-02T09:00:00.010Z',
    ),
  ];
  for (const dataset of [sameTime, interleaved]) {
    for (const ordered of [dataset, dataset.toReversed()]) {
      expect(Tree.sortByCreation(ordered).map((item) => item.id)).toEqual(expectedIds);
      const tree = Tree.bankTree([role], [project], ordered);
      expect(tree.roles[0]?.projects[0]?.facts.map((item) => item.id)).toEqual(expectedIds);
      const pub = PublicBank.publicBankOf([role], [project], ordered, [], {
        education: [],
        certifications: [],
      });
      expect(pub.roles[0]?.projects[0]?.facts).toEqual(expectedIds);
    }
  }
});
