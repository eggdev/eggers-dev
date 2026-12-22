import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as Fields from '@repo/sync/contract/fields';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/*
 * The duties of a posting in its fit rating, with a scripted model: each
 * responsibility is a point beside the qualifications, and an older rating
 * without them still reads.
 */

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 8, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: Actor.testActor }),
    );
  });
}

const jobs = [RateJob.rateJobs, RateJob.rateNewJobs, RateJob.checkModel];
const runJobs = JobRunnerServer.runDueJobs<JobServicesOf<typeof jobs>>(jobs);

const fits = Effect.gen(function* () {
  return yield* Fits.readFits(yield* Database2.Database, org);
});

/** An invented bank: one role, one project and two facts, F1 and F2 in the prompt. */
const seedBank = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather Systems',
    title: 'Platform Engineer',
    start: '2021-01',
  });
  yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue' });
  yield* act(addFactServer, {
    id: 'f-backlog',
    projectId: 'p1',
    text: 'Cut the queue backlog by 40 percent in one quarter.',
  });
  yield* act(addFactServer, {
    id: 'f-guide',
    projectId: 'p1',
    text: 'Wrote the on-call guide that new engineers use.',
  });
});

const addTypedJob = (id: string, posting: string) =>
  act(addJobServer, {
    id,
    url: '',
    read: false,
    company: 'Brindlewood Maps',
    title: 'Platform Engineer',
    place: 'Oslo',
    posting,
  });

const goodAnswer = {
  json: {
    score: 7,
    recommendation: 'Apply',
    summary: 'Your queue work fits most of the posting.',
    strengths: [{ text: 'Has cut a queue backlog by 40 percent', facts: ['F1'] }],
    gaps: ['The posting asks for Go. The bank names no Go work.'],
  },
};

const withDuties = [
  'Brindlewood Maps runs the queues behind its maps.',
  'What you’ll do:',
  '- Run the payments queue in production',
  '- Write the on-call guide',
  '- Lead the move to Kafka',
  'Requirements:',
  '- 3+ years running queues in production',
].join('\n');

const dutyAnswer = {
  json: {
    ...goodAnswer.json,
    qualifications: [
      {
        text: '3+ years running queues in production',
        kind: 'required',
        status: 'found',
        facts: ['F1'],
      },
    ],
    duties: [
      { text: 'Run the payments queue in production', status: 'found', facts: ['F1'] },
      { text: 'Write the on-call guide', status: 'found', facts: ['F2', 'F99'] },
      { text: 'Lead the move to Kafka', status: 'missing', facts: ['F1'] },
    ],
  },
};

test("a rating lists the posting's duties beside its qualifications, and they change neither the grade nor the score", async () => {
  const model = Model.fakeModel();
  model.answer(dutyAnswer);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1', withDuties);
      yield* runJobs;
      return yield* fits;
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), model.layer))),
  );
  const question = model.requests[0]?.question ?? '';
  expect(question).toContain('- Duty: Run the payments queue in production');
  expect(question).toContain('- Required: 3+ years running queues in production');
  expect(model.requests[0]?.instructions).toContain('- duties: at most 12');
  const [fit] = result;
  expect(fit?.qualifications).toEqual([
    {
      kind: 'required',
      text: '3+ years running queues in production',
      status: 'found',
      factIds: ['f-backlog'],
    },
  ]);
  expect(fit?.duties).toEqual([
    { text: 'Run the payments queue in production', status: 'found', factIds: ['f-backlog'] },
    { text: 'Write the on-call guide', status: 'found', factIds: ['f-guide'] },
    // A missing duty cites no fact, and caps nothing.
    { text: 'Lead the move to Kafka', status: 'missing', factIds: [] },
  ]);
  expect(fit?.grade).toBe('A');
  expect(fit?.score).toBe(7);
  expect(fit?.recommendation).toBe('Apply');
});

test('a rating from before the duties reads with none, on the server and as a synced record', async () => {
  const model = Model.fakeModel();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1', withDuties);
      const db = yield* Database2.Database;
      // The row as a rating before the duties wrote it: qualifications only.
      yield* Fits.saveFit(db, {
        ...RateJob.blankFit(org, 'j1', new Date()),
        state: 'rated',
        score: 7,
        recommendation: 'Apply',
        qualifications: [
          { kind: 'required', text: 'Queues in production', status: 'found', factIds: ['f1'] },
        ],
      });
      return yield* fits;
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), model.layer))),
  );
  const [fit] = result;
  expect(fit?.duties).toEqual([]);
  expect(fit?.qualifications).toHaveLength(1);
  // A record an older server sent, with no duties field, still fits the record and reads as no duties.
  const { duties: _duties, ...older } = fit ?? {};
  expect(Fields.unfitting(Jobs.fitRecord.fields, older)).toEqual([]);
  expect(FitChecks.pointsOf(older)).toEqual([
    { kind: 'required', text: 'Queues in production', status: 'found', factIds: ['f1'] },
  ]);
});
