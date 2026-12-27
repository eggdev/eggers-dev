import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { confirmTechnologyServer } from '@repo/bank/commands/confirm-technology.server';
import { deleteFactServer } from '@repo/bank/commands/delete-fact.server';
import { deleteProjectServer } from '@repo/bank/commands/delete-project.server';
import { dismissTechnologyServer } from '@repo/bank/commands/dismiss-technology.server';
import { editProjectServer } from '@repo/bank/commands/edit-project.server';
import * as Bank from '@repo/bank/contract/bank';
import * as FindTechnologies from '@repo/bank/jobs/find-technologies';
import * as BankRepo from '@repo/bank/repo/bank';
import * as BankTesting from '@repo/bank/testing/bank';
import * as ActorTesting from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import * as ModelTesting from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunner from '@repo/sync/runtime/job-runner.server';
import * as SyncDb from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import { Duration, Effect } from 'effect';
import type { Layer } from 'effect';
import { TestClock } from 'effect/testing';

const org = ActorTesting.testActor.organizationId;
const at = '2026-11-21T12:00:00.000Z';
let stamp = 0;

/** Runs a command the way the sync server does: its server change inside a commit. */
function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLogModule.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run({ at, ...input }, { db: tx, actor: ActorTesting.testActor }),
    );
  });
}

/** Waits out the pause, then runs each job that is due, and says how many ran. */
const afterThePause = Effect.gen(function* () {
  yield* TestClock.adjust(Duration.millis(FindTechnologies.technologyPause + 1000));
  return yield* JobRunner.runDueJobs([FindTechnologies.findTechnologiesOf]);
});

/** The technologies of the bank as `<key> <status> <source>`, by key. */
const technologies = Effect.gen(function* () {
  const bank = yield* BankRepo.readBank(yield* SyncDb.Database, org);
  return bank.technologies.map((item) => `${item.key} ${item.status} ${item.source}`).toSorted();
});

function run<A, E>(
  program: Effect.Effect<A, E, Layer.Success<ReturnType<typeof BankTesting.BankJobsTest>>>,
  model?: Layer.Layer<Model>,
) {
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse(at));
      return yield* program;
    }).pipe(Effect.provide(BankTesting.BankJobsTest(model)), Effect.provide(TestClock.layer())),
  );
}

const storefront = 'Rebuilt the storefront on Next.js, with Postgres for orders.';

test('after the pause, the search writes the catalog technologies of a project as suggestions with their passage', async () => {
  const [early, ran, bank] = await run(
    Effect.gen(function* () {
      yield* act(addProjectServer, {
        id: 'p1',
        roleId: '',
        name: 'Storefront',
        context: storefront,
      });
      const before = yield* JobRunner.runDueJobs([FindTechnologies.findTechnologiesOf]);
      const count = yield* afterThePause;
      return [before, count, yield* BankRepo.readBank(yield* SyncDb.Database, org)];
    }),
  );
  expect(early).toBe(0);
  expect(ran).toBe(1);
  expect(
    bank.technologies.map((item) => [item.id, item.name, item.status, item.source, item.evidence]),
  ).toEqual([
    ['p1:nextjs', 'Next.js', 'suggested', 'found', storefront],
    ['p1:postgresql', 'PostgreSQL', 'suggested', 'found', storefront],
  ]);
});

test('a run of edits in one pause makes one search, which reads the latest text', async () => {
  const [ran, found] = await run(
    Effect.gen(function* () {
      yield* act(addProjectServer, { id: 'p1', roleId: '', name: 'Storefront' });
      yield* act(editProjectServer, { id: 'p1', context: 'On React.' });
      yield* act(editProjectServer, { id: 'p1', context: 'On Vue.js.' });
      yield* act(editProjectServer, { id: 'p1', context: 'On Svelte.' });
      return [yield* afterThePause, yield* technologies];
    }),
  );
  expect(ran).toBe(1);
  expect(found).toEqual(['svelte suggested found']);
});

test('the switch "Actively working on" asks for no search, and a project with no text asks for none', async () => {
  const ran = await run(
    Effect.gen(function* () {
      yield* act(addProjectServer, { id: 'p1', roleId: '' });
      yield* act(editProjectServer, { id: 'p1', active: true });
      return yield* afterThePause;
    }),
  );
  expect(ran).toBe(0);
});

test('a dismissed technology is never suggested again, and a confirmed one is never lowered', async () => {
  const [found, bank] = await run(
    Effect.gen(function* () {
      yield* act(addProjectServer, { id: 'p1', roleId: '', context: storefront });
      yield* afterThePause;
      yield* act(dismissTechnologyServer, { id: Bank.technologyIdOf('p1', 'nextjs') });
      yield* act(confirmTechnologyServer, { id: Bank.technologyIdOf('p1', 'postgresql') });
      yield* act(editProjectServer, {
        id: 'p1',
        result: 'Next.js pages and Postgres reports stayed fast.',
      });
      yield* afterThePause;
      return [yield* technologies, yield* BankRepo.readBank(yield* SyncDb.Database, org)];
    }),
  );
  expect(found).toEqual(['nextjs dismissed found', 'postgresql confirmed found']);
  expect(bank.technologies.find((item) => item.key === 'postgresql')?.evidence).toBe(storefront);
});

test('a suggestion whose words left the text goes, and a confirmed one stays', async () => {
  const found = await run(
    Effect.gen(function* () {
      yield* act(addProjectServer, { id: 'p1', roleId: '', context: storefront });
      yield* act(addTechnologyServer, { projectId: 'p1', key: 'redis', name: 'Redis' });
      yield* afterThePause;
      yield* act(confirmTechnologyServer, { id: Bank.technologyIdOf('p1', 'nextjs') });
      yield* act(editProjectServer, { id: 'p1', context: 'Rebuilt the storefront.' });
      yield* afterThePause;
      return yield* technologies;
    }),
  );
  expect(found).toEqual(['nextjs confirmed found', 'redis confirmed owner']);
});

test('the facts count too, and a deleted fact takes its suggestion with it', async () => {
  const [withFact, without] = await run(
    Effect.gen(function* () {
      yield* act(addProjectServer, { id: 'p1', roleId: '', name: 'Load tests' });
      yield* act(addFactServer, {
        id: 'f1',
        projectId: 'p1',
        text: 'Charted every run in Grafana.',
      });
      yield* afterThePause;
      const first = yield* technologies;
      yield* act(deleteFactServer, { id: 'f1' });
      yield* afterThePause;
      return [first, yield* technologies];
    }),
  );
  expect(withFact).toEqual(['grafana suggested found']);
  expect(without).toEqual([]);
});

test('the model adds the names that the text holds, and nothing it invents', async () => {
  const model = ModelTesting.fakeModel();
  model.answer({ json: { technologies: ['Temporal', 'Kafka', 'Next.js', 'Kubernetes'] } });
  const bank = await run(
    Effect.gen(function* () {
      const context = 'Order workflows run on Temporal, and the pages on Next.js.';
      yield* act(addProjectServer, { id: 'p1', roleId: '', name: 'Orders', context });
      yield* afterThePause;
      return yield* BankRepo.readBank(yield* SyncDb.Database, org);
    }),
    model.layer,
  );
  expect(bank.technologies.map((item) => [item.key, item.name, item.status, item.source])).toEqual([
    ['nextjs', 'Next.js', 'suggested', 'found'],
    ['temporal', 'Temporal', 'suggested', 'found'],
  ]);
  expect(model.requests).toHaveLength(1);
  expect(model.requests[0]?.question).toBe(
    'Orders\nOrder workflows run on Temporal, and the pages on Next.js.',
  );
});

test('a failed model call leaves the catalog suggestions, and the search does not run again', async () => {
  const model = ModelTesting.fakeModel();
  model.answer({ problem: 'busy' });
  const [found, again] = await run(
    Effect.gen(function* () {
      yield* act(addProjectServer, { id: 'p1', roleId: '', context: storefront });
      yield* afterThePause;
      return [yield* technologies, yield* afterThePause];
    }),
    model.layer,
  );
  expect(found).toEqual(['nextjs suggested found', 'postgresql suggested found']);
  expect(again).toBe(0);
});

test('a project deleted before its search gets nothing', async () => {
  const [ran, found] = await run(
    Effect.gen(function* () {
      yield* act(addProjectServer, { id: 'p1', roleId: '', context: storefront });
      yield* act(deleteProjectServer, { id: 'p1' });
      return [yield* afterThePause, yield* technologies];
    }),
  );
  expect(ran).toBe(1);
  expect(found).toEqual([]);
});

test('clearing the final project text removes stale suggestions without calling the model', async () => {
  const model = ModelTesting.fakeModel();
  model.answer({ json: { technologies: ['PostgreSQL'] } });
  const found = await run(
    Effect.gen(function* () {
      yield* act(addProjectServer, { id: 'p1', roleId: '', context: 'Ran on PostgreSQL.' });
      yield* afterThePause;
      const before = yield* technologies;
      yield* act(editProjectServer, { id: 'p1', context: '' });
      yield* afterThePause;
      return { before, after: yield* technologies };
    }),
    model.layer,
  );
  expect(found).toEqual({ before: ['postgresql suggested found'], after: [] });
  expect(model.requests).toHaveLength(1);
});
