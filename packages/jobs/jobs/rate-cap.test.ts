import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { testActor } from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { pullNowServer } from '@repo/jobs/commands/pull-now.server';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { checkModel, rateJobs, rateNewJobs, ratedPerDay } from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { readFits } from '@repo/jobs/repo/fits';
import { greenhouseJson } from '@repo/jobs/testing/fixtures';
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
const nextAt = () => new Date(Date.UTC(2026, 10, 21, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: testActor }),
    );
  });
}

const jobs = [pullBoards, readPosting, rateJobs, rateNewJobs, checkModel];
const runJobs = runDueJobs<JobServicesOf<typeof jobs>>(jobs);

/** A board of `count` postings, the same ones each time and more as it grows. */
const postingsUpTo = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: String(1000 + index),
    title: `Engineer ${index}`,
    place: 'Oslo',
    html: '<p>Run the platform.</p>',
  }));

const answer = {
  json: {
    score: 6,
    recommendation: 'Maybe',
    summary: 'Some of the queue work fits.',
    strengths: [{ text: 'Has cut a queue backlog by 40 percent', facts: ['F1'] }],
    gaps: [],
  },
};

test('the hourly pulls rate at most 100 jobs in 24 hours, so the model and its gateway stay in reach', async () => {
  const boards = fakeBoards();
  const board = 'https://boards.greenhouse.io/fernwick';
  const model = fakeModel();
  model.answer(...Array.from({ length: ratedPerDay + 30 }, () => answer));
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Quillfeather Systems',
        title: 'Platform Engineer',
        start: '2021-01',
        at: nextAt(),
      });
      yield* act(addProjectServer, {
        id: 'p1',
        roleId: 'r1',
        name: 'Payments queue',
        at: nextAt(),
      });
      yield* act(addFactServer, {
        id: 'f1',
        projectId: 'p1',
        text: 'Cut the queue backlog by 40 percent in one quarter.',
        at: nextAt(),
      });
      boards.answer(board, greenhouseJson('fernwick', postingsUpTo(30)));
      yield* act(addCompanyServer, { id: 'c1', name: 'Fernwick', boardUrl: board, at: nextAt() });
      yield* runJobs;
      yield* runJobs;
      // Each later pull finds 30 new postings, as a busy hour would.
      for (const count of [60, 90, 120, 150]) {
        boards.answer(board, greenhouseJson('fernwick', postingsUpTo(count)));
        yield* act(pullNowServer, { at: nextAt() });
        yield* runJobs;
        yield* runJobs;
      }
      return yield* readFits(yield* Database, org);
    }).pipe(Effect.provide(JobsTest(boards, model.layer))),
  );
  expect(ratedPerDay).toBe(100);
  expect(model.requests).toHaveLength(100);
  expect(result).toHaveLength(100);
}, 60_000);
