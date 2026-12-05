import { expect, test } from 'bun:test';

import { testActor } from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { checkModel, rateJobs, rateNewJobs } from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { readJobs } from '@repo/jobs/repo/jobs';
import { ashbyJson, greenhouseJson, leverJson } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards } from '@repo/jobs/testing/jobs';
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

const platform = { id: '101', title: 'Platform Engineer', place: 'Oslo', html: '<p>Run it.</p>' };
const data = { id: '102', title: 'Data Engineer', place: 'Remote', html: '<p>Keep it.</p>' };

test('an unreadable source link refuses the save before creating a job', async () => {
  const boards = fakeBoards();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const refusal = yield* act(addJobServer, {
        id: 'j1',
        url: 'https://careers.fernwick.example/platform',
        readUrl: 'https://job-boards.greenhouse.io/fernwick',
        title: 'Platform Engineer',
        read: true,
        at: nextAt(),
      }).pipe(Effect.flip);
      return { refusal, jobs: (yield* readJobs(yield* Database, org)).jobs };
    }).pipe(Effect.provide(JobsTest(boards))),
  );
  expect(result.refusal).toMatchObject({ code: 'invalid-value' });
  expect(result.jobs).toHaveLength(0);
  expect(boards.reads.size).toBe(0);
});

test('a pull and a read of one posting keep the time it went up and the details its board gives', async () => {
  const boards = fakeBoards();
  boards.answer(
    'https://jobs.lever.co/ottermile',
    leverJson('ottermile', [{ ...platform, remote: true }]),
  );
  boards.answer('https://jobs.ashbyhq.com/brindle', ashbyJson('brindle', [data]));
  boards.answer('https://boards.greenhouse.io/fernwick', greenhouseJson('fernwick', [platform]));
  const after = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Ottermile',
        boardUrl: 'https://jobs.lever.co/ottermile',
        at: nextAt(),
      });
      yield* act(addCompanyServer, {
        id: 'c2',
        name: 'Brindle',
        boardUrl: 'https://jobs.ashbyhq.com/brindle',
        at: nextAt(),
      });
      yield* act(addJobServer, {
        id: 'j1',
        url: 'https://careers.fernwick.example/platform',
        readUrl: 'https://job-boards.greenhouse.io/fernwick/jobs/101',
        read: true,
        at: nextAt(),
      });
      yield* runJobs;
      return yield* readJobs(yield* Database, org);
    }).pipe(Effect.provide(JobsTest(boards))),
  );
  const byCompany = new Map(after.jobs.map((job) => [job.company, job]));
  expect(byCompany.get('Ottermile')).toMatchObject({
    postedAt: new Date(1_763_600_000_000).toISOString(),
    closesAt: '',
    workplace: 'Remote',
    employment: 'Full-time',
    pay: '70,000–90,000 EUR a year',
    appliedAt: '',
    history: [],
  });
  expect(byCompany.get('Brindle')).toMatchObject({
    postedAt: '2026-11-19T10:00:00.000Z',
    department: 'Engineering',
    pay: '€80K – €100K',
  });
  expect(byCompany.get('fernwick')).toMatchObject({
    url: 'https://careers.fernwick.example/platform',
    postingKey: 'greenhouse:fernwick:101',
    postedAt: '2026-11-18T13:30:00.000Z',
    closesAt: '2027-01-05T07:45:00.000Z',
    department: 'Engineering',
    pay: '120,000–150,000 USD',
  });
});
