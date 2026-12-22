import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as ImportPlan from '@repo/bank/contract/import-plan';
import * as ImportReport from '@repo/bank/contract/import-report';
import type { ReportItem } from '@repo/bank/contract/import-report';
import * as PublicBank from '@repo/bank/contract/public';
import * as BankRepo from '@repo/bank/repo/bank';
import { importBankBlock } from '@repo/bank/service/bank-import';
import type { BankImportRequest, BankImportResult } from '@repo/bank/service/bank-import';
import * as BankTesting from '@repo/bank/testing/bank';
import * as ImportTesting from '@repo/bank/testing/import';
import * as ActorTesting from '@repo/identity/testing/actor';
import * as SyncDb from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect } from 'effect';

/*
 * The machine import on the server: the screen's plan with its default
 * ticks, written through the bank's own add commands in one transaction.
 */

const org = ActorTesting.testActor.organizationId;
const at = '2026-12-09T10:00:00.000Z';
let next = 0;

/** Imports a block as the test owner, with a new base ID each time, as the route does. */
function run(text: string, options: Partial<Omit<BankImportRequest, 'text'>> = {}) {
  next += 1;
  return importBankBlock(
    ActorTesting.testActor,
    { text, roleId: options.roleId, dryRun: options.dryRun ?? false },
    { base: `0f8e2b7c-0000-4000-8000-${String(next).padStart(12, '0')}`, at },
  );
}

const bank = Effect.gen(function* () {
  return yield* BankRepo.readBank(yield* SyncDb.Database, org);
});

/** The number of transactions in the log: each one reaches every open studio. */
const head = Effect.gen(function* () {
  return yield* (yield* EventLogModule.EventLog).head(org);
});

function server<A, E>(
  program: Effect.Effect<A, E, SyncDb.Database | EventLogModule.EventLog | Outbox | SyncGroups>,
) {
  return Effect.runPromise(program.pipe(Effect.provide(BankTesting.BankJobsTest())));
}

/** The items of a result, as `kind label: added|reason`. */
function itemsOf(result: BankImportResult) {
  if (!result.found) {
    throw new Error('The role was not found.');
  }
  return result.body.items.map((item: ReportItem) => {
    const added = 'added' in item ? item.added : item.wouldAdd;
    return `${item.kind} ${item.label}: ${added ? 'yes' : (item.reason ?? '')}`;
  });
}

const mined = JSON.stringify(ImportTesting.minedBlock);

test('a dry run reports what the import would add and writes nothing', async () => {
  const [result, read, events] = await server(
    Effect.gen(function* () {
      const answer = yield* run(`Here it is:\n\n\`\`\`bank-import\n${mined}\n\`\`\`\n`, {
        dryRun: true,
      });
      return [answer, yield* bank, yield* head] as const;
    }),
  );
  expect(itemsOf(result)).toEqual([
    'role Quillby: yes',
    'project Route planner rewrite: yes',
    'fact Cut route time from 40 s to 2 s.: yes',
    'fact Saved about 300 courier hours a week.: Waits for your answer. Question: Is 300 hours a week the right number?',
    'technology PostgreSQL: yes',
    'technology Kafka: yes',
    'school Fernwick University: yes',
    'certification Cloud Architect: yes',
  ]);
  expect(result.found && result.body.items.every((item) => 'wouldAdd' in item)).toBe(true);
  expect(result.found && result.body.items.some((item) => item.id !== undefined)).toBe(false);
  expect([read.roles, read.projects, read.facts, read.education, read.certifications]).toEqual([
    [],
    [],
    [],
    [],
    [],
  ]);
  expect(events).toBe(0);
});

test('an import writes the ticked items in one transaction, and the same block again adds nothing', async () => {
  const [first, afterFirst, read, second, afterSecond, again] = await server(
    Effect.gen(function* () {
      const one = yield* run(mined);
      const events = yield* head;
      const written = yield* bank;
      const two = yield* run(mined);
      return [one, events, written, two, yield* head, yield* bank] as const;
    }),
  );
  expect(afterFirst).toBe(1);
  const role = read.roles[0];
  expect(read.roles).toHaveLength(1);
  expect(role ?? null).toEqual(
    expect.objectContaining({
      employer: 'Quillby',
      website: 'https://www.quillby.example',
    }),
  );
  expect(read.projects.map((project) => [project.name, project.roleId])).toEqual([
    ['Route planner rewrite', role?.id ?? 'missing-role'],
  ]);
  expect(read.facts.map((fact) => [fact.text, fact.source])).toEqual([
    ['Cut route time from 40 s to 2 s.', 'owner'],
  ]);
  expect(read.technologies.map((item) => `${item.name} ${item.status}`).toSorted()).toEqual([
    'Kafka confirmed',
    'PostgreSQL confirmed',
  ]);
  expect(read.certifications).toMatchObject([{ name: 'Cloud Architect', private: true }]);
  // Each added item names its record.
  expect(first.found && first.body.items.find((item) => item.kind === 'role')?.id).toBe(role?.id);

  expect(itemsOf(second)).toEqual([
    `role Quillby: Adds to your existing role at Quillby (${role?.id ?? ''}).`,
    `project Route planner rewrite: ${ImportReport.projectExists}`,
    `fact Cut route time from 40 s to 2 s.: ${ImportReport.projectLeftOut}`,
    `fact Saved about 300 courier hours a week.: ${ImportReport.projectLeftOut}`,
    `technology PostgreSQL: ${ImportReport.projectLeftOut}`,
    `technology Kafka: ${ImportReport.projectLeftOut}`,
    `school Fernwick University: ${ImportReport.alreadyHeld}`,
    `certification Cloud Architect: ${ImportReport.alreadyHeld}`,
  ]);
  expect(second.found && second.body.home?.id).toBe(role?.id);
  // Nothing to add commits nothing.
  expect(afterSecond).toBe(1);
  expect(again).toEqual(read);
});

test('a fact that the bank says already, in any project, stays out with the fact it found', async () => {
  const block = JSON.stringify({
    version: 1,
    projects: [
      {
        name: 'Billing',
        facts: [{ text: 'Cut invoice time from 9 days to 2.' }, { text: 'Paid 400 vendors.' }],
      },
    ],
  });
  const [result, read] = await server(
    Effect.gen(function* () {
      const context = { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
      yield* addProjectServer.run({ id: 'p0', roleId: '', name: 'Invoices', at }, context);
      yield* addFactServer.run(
        {
          id: 'f0',
          projectId: 'p0',
          text: 'cut invoice time from 9 days to 2',
          private: true,
          at,
        },
        context,
      );
      return [yield* run(block), yield* bank] as const;
    }),
  );
  expect(itemsOf(result)).toEqual([
    'project Billing: yes',
    'fact Cut invoice time from 9 days to 2.: Already in your bank: “cut invoice time from 9 days to 2” (Invoices)',
    'fact Paid 400 vendors.: yes',
  ]);
  expect(read.facts.map((fact) => fact.text).toSorted()).toEqual([
    'Paid 400 vendors.',
    'cut invoice time from 9 days to 2',
  ]);
});

test('onto a role, the projects go to that role, and the role, schools and certifications stay out', async () => {
  const [result, read, missing] = await server(
    Effect.gen(function* () {
      const context = { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
      yield* addRoleServer.run(
        {
          id: 'r-acme',
          employer: 'Acme',
          title: 'Engineer',
          start: '2023-01',
          at,
        },
        context,
      );
      const onRole = yield* run(mined, { roleId: 'r-acme' });
      return [onRole, yield* bank, yield* run(mined, { roleId: 'r-gone' })] as const;
    }),
  );
  expect(result.found && result.body.ignored).toEqual([
    'The role in this block is left out. Its projects go to this role.',
    'Schools and certifications are left out here. Import them from the knowledge bank.',
  ]);
  expect(itemsOf(result).map((line) => line.split(' ')[0])).toEqual([
    'project',
    'fact',
    'fact',
    'technology',
    'technology',
  ]);
  expect(read.roles.map((role) => role.employer)).toEqual(['Acme']);
  expect(read.projects.map((project) => project.roleId)).toEqual(['r-acme']);
  expect([read.education, read.certifications]).toEqual([[], []]);
  expect(missing).toEqual({
    found: false,
    roles: [
      {
        id: 'r-acme',
        kind: 'job',
        employer: 'Acme',
        title: 'Engineer',
        start: '2023-01',
        end: '',
      },
    ],
  });
});

test('private items go in private, and the public bank never shows them', async () => {
  const block = JSON.stringify({
    version: 1,
    role: {
      employer: 'Hidden Co',
      start: '2020-01',
      end: '2021-01',
      private: true,
    },
    projects: [
      {
        name: 'Open work',
        facts: [{ text: 'A secret number: 42.', private: true }],
      },
      { name: 'Hidden work', private: true, facts: [{ text: 'Shipped it.' }] },
    ],
    education: [{ school: 'Hidden School', private: true }],
  });
  const [read, shown] = await server(
    Effect.gen(function* () {
      yield* run(block);
      const written = yield* bank;
      const visible = PublicBank.publicBankOf(
        written.roles,
        written.projects,
        written.facts,
        written.technologies,
        written,
      );
      return [written, JSON.stringify(visible)] as const;
    }),
  );
  expect(read.roles.map((role) => role.private)).toEqual([true]);
  expect(read.projects.map((project) => [project.name, project.private]).toSorted()).toEqual([
    ['Hidden work', true],
    ['Open work', false],
  ]);
  expect(read.facts.find((fact) => fact.text === 'A secret number: 42.')?.private).toBe(true);
  expect(read.education.map((school) => school.private)).toEqual([true]);
  for (const hidden of ['Hidden Co', 'Hidden work', 'A secret number', 'Hidden School']) {
    expect(shown).not.toContain(hidden);
  }
});

test('an item with a problem stays out with its problem, and the rest goes in', async () => {
  const brokenRole = JSON.stringify({
    version: 1,
    role: { employer: 'Quillby', start: '2022-13' },
    projects: [{ name: 'Lost work', facts: [{ text: 'Did it.' }] }],
  });
  const brokenItems = JSON.stringify({
    version: 1,
    projects: [
      {
        name: 'Courier app',
        facts: [{ text: '' }, { text: 'Shipped to 3 cities.' }],
      },
    ],
    certifications: [{ name: 'Cloud Architect', year: 'last year' }],
  });
  const [role, items, read] = await server(
    Effect.gen(function* () {
      return [yield* run(brokenRole), yield* run(brokenItems), yield* bank] as const;
    }),
  );
  const roleLines = itemsOf(role);
  expect(roleLines[0]).toStartWith('role Quillby: ');
  expect(roleLines[0]).not.toEndWith(': yes');
  expect(roleLines.slice(1)).toEqual([
    `project Lost work: ${ImportPlan.fixRoleFirst}`,
    `fact Did it.: ${ImportReport.projectLeftOut}`,
  ]);
  const itemLines = itemsOf(items);
  expect(itemLines[0]).toBe('project Courier app: yes');
  expect(itemLines[1]).toStartWith('fact : ');
  expect(itemLines[1]).not.toEndWith(': yes');
  expect(itemLines[2]).toBe('fact Shipped to 3 cities.: yes');
  expect(itemLines[3]).toStartWith('certification Cloud Architect: ');
  expect(itemLines[3]).not.toEndWith(': yes');
  expect(read.roles).toEqual([]);
  expect(read.projects.map((project) => project.name)).toEqual(['Courier app']);
  expect(read.facts.map((fact) => fact.text)).toEqual(['Shipped to 3 cities.']);
  expect(read.certifications).toEqual([]);
});

test('a text that is not a block says why, lists the roles and writes nothing', async () => {
  const [empty, broken, events] = await server(
    Effect.gen(function* () {
      const context = { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
      yield* addRoleServer.run({ id: 'r1', employer: 'Acme', start: '2023-01', at }, context);
      return [
        yield* run('', { dryRun: true }),
        yield* run('{ "version": 1, '),
        yield* head,
      ] as const;
    }),
  );
  expect(empty).toMatchObject({
    found: true,
    body: {
      problem: 'Paste a bank-import block first.',
      items: [],
      roles: [{ id: 'r1' }],
    },
  });
  expect(broken.found && broken.body.problem).toStartWith('This is not valid JSON.');
  expect(events).toBe(0);
});
