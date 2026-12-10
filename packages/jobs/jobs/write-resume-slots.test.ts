import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { testActor } from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import { checkModel, rateJobs, rateNewJobs } from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { writeResumes } from '@repo/jobs/jobs/write-resume';
import { findResume } from '@repo/jobs/repo/resumes';
import { JobsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { fakeModel } from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/*
 * The writer's calls run in parallel, one for each group of slots: a role
 * with three slots gets a call of its own, a smaller role shares one. A call
 * that fails leaves its slots as their facts, as written, and the other
 * calls' lines stand.
 */

const org = testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 9, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: testActor }),
    );
  });
}

const jobs = [readPosting, rateJobs, rateNewJobs, checkModel, writeResumes];
const runJobs = runDueJobs<JobServicesOf<typeof jobs>>(jobs);

/** A current role of three unrelated facts, and an older one of one fact. */
const facts = [
  ['f-a1', 'p-now', 'Cut the queue backlog by 40 percent in one quarter.'],
  ['f-a2', 'p-now', 'Wrote the on-call guide that new engineers use.'],
  ['f-a3', 'p-now', 'Moved billing exports onto nightly snapshots.'],
  ['f-b1', 'p-old', 'Built the route planner for delivery drivers.'],
] as const;
const seed = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r-now',
    employer: 'Quillfeather Systems',
    title: 'Platform Engineer',
    start: '2021-01',
  });
  yield* act(addRoleServer, {
    id: 'r-old',
    employer: 'Brindlewood Maps',
    title: 'Engineer',
    start: '2018-01',
    end: '2019-06',
  });
  yield* act(addProjectServer, { id: 'p-now', roleId: 'r-now', name: 'Payments queue' });
  yield* act(addProjectServer, { id: 'p-old', roleId: 'r-old', name: 'Routing' });
  for (const [id, projectId, text] of facts) {
    yield* act(addFactServer, { id, projectId, text });
  }
  yield* act(addJobServer, {
    id: 'j1',
    url: '',
    read: false,
    company: 'Fernwick Maps',
    title: 'Platform Engineer',
    place: 'Oslo',
    posting: 'Run the platform.',
  });
});

const rating = {
  json: { score: 7, recommendation: 'Apply', summary: 'Queue work fits.', strengths: [], gaps: [] },
};

test('each group of slots gets its own call at once; a failed call keeps its slots as their facts, and the other lines stand', async () => {
  const model = fakeModel();
  model.answer(
    rating,
    { problem: 'busy' },
    {
      json: {
        slots: [
          { slotId: 'S4', part: 'Action', text: 'Built the route planner for delivery drivers' },
        ],
      },
    },
    { json: { summary: [] } },
  );
  const resume = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed;
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1' });
      yield* runJobs;
      return yield* findResume(yield* Database, org, 'j1');
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  const [current, older] = [
    String(model.requests[1]?.question),
    String(model.requests[2]?.question),
  ];
  expect(['S1', 'S2', 'S3'].every((id) => current.includes(`Slot ${id}\n`))).toBe(true);
  expect(current).not.toContain('Slot S4');
  expect(older).toContain('Slot S4\nRole: Engineer, Brindlewood Maps, Jan 2018 – Jun 2019');
  expect(older).not.toContain('Slot S1');
  // Each call is a few kilobytes, never the whole bank.
  expect(current.length + older.length).toBeLessThan(4000);
  // No rewrite for a failed call, and no check of a line that quotes its fact.
  expect(model.requests).toHaveLength(4);
  expect(resume?.state).toBe('ready');
  expect(resume?.lines.map((line) => [line.text, line.factIds, line.refused])).toEqual([
    [facts[0][2], ['f-a1'], undefined],
    [facts[1][2], ['f-a2'], undefined],
    [facts[2][2], ['f-a3'], undefined],
    ['Built the route planner for delivery drivers', ['f-b1'], undefined],
  ]);
});
