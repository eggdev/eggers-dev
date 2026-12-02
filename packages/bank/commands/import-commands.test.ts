import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import {
  addFact,
  addProject,
  addRole,
  factRecord,
  markPrivate,
  projectRecord,
  roleRecord,
} from '@repo/bank/contract/bank';
import { addCertification, addEducation } from '@repo/bank/contract/credentials';
import { defaultTicks, previewImport } from '@repo/bank/contract/import-plan';
import { importSteps, runImport } from '@repo/bank/contract/import-steps';
import type { ImportStep } from '@repo/bank/contract/import-steps';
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
    (input: I): { readonly id: string } | undefined => {
      const id = pool.runStamped(command, { ...input, at }).input?.id;
      return typeof id === 'string' ? { id } : undefined;
    };
  const { failed } = runImport(preview, defaultTicks(preview), {
    role: stamped(addRole),
    project: stamped(addProject),
    fact: stamped(addFact),
    technology: (input) => pool.runStamped(addTechnology, { ...input, at }).input,
    education: stamped(addEducation),
    certification: stamped(addCertification),
    markPrivate: (mark) => pool.run(markPrivate, { ...mark, at }),
  });
  expect([...failed]).toEqual([]);
  const all = <Row extends RecordRow>(model: Model<Row>) =>
    pool.ids(model).flatMap((id) => pool.get(model, id) ?? []);
  const tree = bankTree(all(roleRecord), all(projectRecord), all(factRecord));
  expect(tree.roles.map((node) => node.role.employer)).toEqual(['Quillby']);
  expect(shape(tree)).toEqual(expected);
});

test('on the server, every command takes the import, private marks hold, and technologies are confirmed', async () => {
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
        if ('private' in step && step.private) {
          yield* markPrivateServer.run({ record: step.kind, id: step.id, private: true, at }, ctx);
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
