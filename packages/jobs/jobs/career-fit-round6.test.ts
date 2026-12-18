import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { testActor } from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { rateJobServer } from '@repo/jobs/commands/rate-job.server';
import { noPreferences } from '@repo/jobs/contract/preferences';
import { rateJobs } from '@repo/jobs/jobs/rate-job';
import { findFit } from '@repo/jobs/repo/fits';
import { bankPromptOf, checkedFit } from '@repo/jobs/service/fit';
import { JobsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { fakeModel } from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const org = testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 18, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    return yield* log.commit(org, `round6-career:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: testActor }),
    );
  });
}

const jobs = [rateJobs];
const runJobs = runDueJobs<JobServicesOf<typeof jobs>>(jobs);

test('checkedFit and persisted deep rateJob reject dual-direction single clauses and accept aligned clauses', async () => {
  const prompt = bankPromptOf(
    { roles: [], projects: [], facts: [], technologies: [] },
    noPreferences,
  );
  const inverted = checkedFit(
    {
      score: 7,
      recommendation: 'Maybe',
      summary: 'Relevant engineering background.',
      roleProblem: 'Increase query latency to reduce throughput',
      strengths: [],
      gaps: [],
    },
    prompt,
    'Increase throughput and reduce query latency.',
  );
  expect(inverted.roleProblem).toBe('');

  const aligned = checkedFit(
    {
      score: 7,
      recommendation: 'Maybe',
      summary: 'Relevant engineering background.',
      roleProblem: 'Reduce query latency to increase throughput',
      strengths: [],
      gaps: [],
    },
    prompt,
    'Increase throughput and reduce query latency.',
  );
  expect(aligned.roleProblem).toBe('Reduce query latency to increase throughput');

  const model = fakeModel();
  model.answer({
    json: {
      score: 7,
      recommendation: 'Maybe',
      summary: 'Relevant backend skills.',
      roleProblem: 'Increase query latency to reduce throughput',
      strengths: [{ text: 'Reduced query tail latency.', facts: ['F1'] }],
      gaps: [],
    },
  });
  const stored = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r-dual',
        employer: 'Quill Systems',
        title: 'Backend Engineer',
        start: '2022-01',
        at: nextAt(),
      });
      yield* act(addProjectServer, { id: 'p-dual', roleId: 'r-dual', name: 'API', at: nextAt() });
      yield* act(addFactServer, {
        id: 'f-dual',
        projectId: 'p-dual',
        text: 'Reduced query tail latency.',
        at: nextAt(),
      });
      yield* act(addJobServer, {
        id: 'j-dual',
        url: '',
        read: false,
        company: 'Harbor',
        title: 'Backend Engineer',
        place: 'Remote',
        posting: 'Increase throughput and reduce query latency.',
        at: nextAt(),
      });
      yield* act(rateJobServer, { id: 'j-dual', depth: 'deep', at: nextAt() });
      yield* runJobs;
      return yield* findFit(yield* Database, org, 'j-dual');
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(model.requests).toHaveLength(1);
  expect(stored?.state).toBe('rated');
  expect(stored?.roleProblem).toBe('');

  const asInverted = checkedFit(
    {
      score: 7,
      recommendation: 'Maybe',
      summary: 'Relevant engineering background.',
      roleProblem: 'Query latency increased as throughput decreased',
      strengths: [],
      gaps: [],
    },
    prompt,
    'Increase throughput and reduce query latency.',
  );
  expect(asInverted.roleProblem).toBe('');

  const asAligned = checkedFit(
    {
      score: 7,
      recommendation: 'Maybe',
      summary: 'Relevant engineering background.',
      roleProblem: 'Query latency decreased as throughput increased',
      strengths: [],
      gaps: [],
    },
    prompt,
    'Increase throughput and reduce query latency.',
  );
  expect(asAligned.roleProblem).toBe('Query latency decreased as throughput increased');

  model.answer({
    json: {
      score: 7,
      recommendation: 'Maybe',
      summary: 'Relevant backend skills.',
      roleProblem: 'Query latency increased as throughput decreased',
      strengths: [{ text: 'Reduced query tail latency.', facts: ['F1'] }],
      gaps: [],
    },
  });
  const storedAs = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r-as',
        employer: 'Quill Systems',
        title: 'Backend Engineer',
        start: '2022-01',
        at: nextAt(),
      });
      yield* act(addProjectServer, { id: 'p-as', roleId: 'r-as', name: 'API', at: nextAt() });
      yield* act(addFactServer, {
        id: 'f-as',
        projectId: 'p-as',
        text: 'Reduced query tail latency.',
        at: nextAt(),
      });
      yield* act(addJobServer, {
        id: 'j-as',
        url: '',
        read: false,
        company: 'Harbor',
        title: 'Backend Engineer',
        place: 'Remote',
        posting: 'Increase throughput and reduce query latency.',
        at: nextAt(),
      });
      yield* act(rateJobServer, { id: 'j-as', depth: 'deep', at: nextAt() });
      yield* runJobs;
      return yield* findFit(yield* Database, org, 'j-as');
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(storedAs?.state).toBe('rated');
  expect(storedAs?.roleProblem).toBe('');
});
