import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import {
  addFact,
  addProject,
  addRole,
  factRecord,
  projectRecord,
  roleRecord,
} from '@repo/bank/contract/bank';
import { addCertification, addEducation } from '@repo/bank/contract/credentials';
import { defaultTicks, previewImport } from '@repo/bank/contract/import-plan';
import { runImport } from '@repo/bank/contract/import-run';
import { importSteps } from '@repo/bank/contract/import-steps';
import type { ImportStep } from '@repo/bank/contract/import-steps';
import { publicBankOf } from '@repo/bank/contract/public';
import { addTechnology } from '@repo/bank/contract/technology-commands';
import { bankTree, projectsIn } from '@repo/bank/contract/tree';
import { readBank } from '@repo/bank/repo/bank';
import { bankClient } from '@repo/bank/runtime/client';
import { BankTest } from '@repo/bank/testing/bank';
import { blockOf, minedBlock } from '@repo/bank/testing/import';
import { testActor } from '@repo/identity/testing/actor';
import type { Model, RecordRow } from '@repo/sync/contract/record';
import { createPool } from '@repo/sync/runtime/pool';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';
import { TestClock } from 'effect/testing';

/*
 * The steps of an import run through the bank's own commands, on the device
 * and on the server, with one time stamped on every record. The facts and
 * the projects still keep the order of the block.
 */

const at = '2026-12-02T09:00:00.000Z';

/** A block with two projects of several facts each, so an order by ID alone would show. */
const block = blockOf(
  JSON.stringify({
    ...minedBlock,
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

const preview = previewImport(block, bankTree([], [], []), { kind: 'bank' });

/** The steps of the block, as an Add whose first record took the ID `base`. */
function stepsOfTheBlock(base: string): ReadonlyArray<ImportStep> {
  return importSteps(preview, defaultTicks(preview), base);
}

/** Each project's name with its facts, in the order of the tree. */
const shape = (tree: ReturnType<typeof bankTree>) =>
  projectsIn(tree).map((node) => [node.project.name, node.facts.map((fact) => fact.text)]);

const expected = [
  ['Route planner rewrite', ['One.', 'Two.', 'Three.', 'Four.', 'Five.']],
  ['Courier app', ['Six.', 'Seven.', 'Eight.']],
];

test('on the device, an import shows at once in the order of the block', () => {
  const pool = createPool(bankClient.localChanges, bankClient.contract);
  const stamped =
    <I>(command: Parameters<typeof pool.runStamped>[0]) =>
    (input: I) =>
      pool.runStamped(command, { ...input, at });
  const { failed } = runImport(preview, defaultTicks(preview), {
    role: stamped(addRole),
    project: stamped(addProject),
    fact: stamped(addFact),
    technology: stamped(addTechnology),
    education: stamped(addEducation),
    certification: stamped(addCertification),
  });
  expect([...failed]).toEqual([]);
  const all = <Row extends RecordRow>(model: Model<Row>) =>
    pool.ids(model).flatMap((id) => pool.get(model, id) ?? []);
  const tree = bankTree(all(roleRecord), all(projectRecord), all(factRecord));
  expect(tree.roles.map((node) => node.role.employer)).toEqual(['Quillby']);
  expect(shape(tree)).toEqual(expected);
});

test('on the server, every command takes the import, private items are private, and technologies are confirmed', async () => {
  // The ID that the pool made for the first record: any UUID.
  const steps = stepsOfTheBlock('0f8e2b7c-5d41-4c1e-9a3b-2e6f7d8c9b10');
  const bank = await Effect.runPromise(
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse(at));
      const ctx = { db: yield* Database, actor: testActor };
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
      return yield* readBank(ctx.db, testActor.organizationId);
    }).pipe(Effect.provide(BankTest()), Effect.provide(TestClock.layer())),
  );
  // The server stamped one time on every record, so only the sorted IDs keep the order.
  expect(new Set(bank.facts.map((fact) => fact.createdAt)).size).toBe(1);
  const tree = bankTree(bank.roles, bank.projects, bank.facts);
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
  const courier = projectsIn(tree)[1];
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
  const bank = yield* readBank(yield* Database, testActor.organizationId);
  return JSON.stringify(
    publicBankOf(bank.roles, bank.projects, bank.facts, bank.technologies, bank),
  );
});

test('an item added with private true is never in the public bank, not even right after its add', async () => {
  const reads = await Effect.runPromise(
    Effect.gen(function* () {
      const ctx = { db: yield* Database, actor: testActor };
      const seen: Array<string> = [];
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
      const bank = yield* readBank(ctx.db, testActor.organizationId);
      return { seen, bank };
    }).pipe(Effect.provide(BankTest())),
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
      const ctx = { db: yield* Database, actor: testActor };
      yield* addRoleServer.run({ id: 'r1', employer: 'Open Role Co', at }, ctx);
      yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Open project', at }, ctx);
      yield* addFactServer.run({ id: 'f1', projectId: 'p1', text: 'An open fact.', at }, ctx);
      yield* addEducationServer.run({ id: 'e1', school: 'Open School', at }, ctx);
      yield* addCertificationServer.run({ id: 'c1', name: 'Open Certificate', at }, ctx);
      const bank = yield* readBank(ctx.db, testActor.organizationId);
      return { bank, read: yield* publicNow };
    }).pipe(Effect.provide(BankTest())),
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
  const pool = createPool(bankClient.localChanges, bankClient.contract);
  const role = pool.runStamped(addRole, { employer: 'Open Role Co', at }).input?.id ?? '';
  const hidden =
    pool.runStamped(addRole, { employer: 'Hidden', private: true, at }).input?.id ?? '';
  expect(pool.get(roleRecord, role)?.private).toBe(false);
  expect(pool.get(roleRecord, hidden)?.private).toBe(true);
});
