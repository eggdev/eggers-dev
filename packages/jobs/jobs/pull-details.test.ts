import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 10, 21, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
}

const jobs = [
  PullBoards.pullBoards,
  readPosting,
  RateJob.rateJobs,
  RateJob.rateNewJobs,
  RateJob.checkModel,
];
const runJobs = JobRunnerServer.runDueJobs<JobServicesOf<typeof jobs>>(jobs);

const platform = { id: '101', title: 'Platform Engineer', place: 'Oslo', html: '<p>Run it.</p>' };
const data = { id: '102', title: 'Data Engineer', place: 'Remote', html: '<p>Keep it.</p>' };

test('saving a stale opening preserves a matching typed application and permits distinct board postings', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addJobServer, {
        id: 'original',
        url: '',
        company: 'Fernwick, Inc.',
        title: 'Sr. Front-end Engineer',
        read: false,
        at: nextAt(),
      });
      yield* act(setStageServer, { id: 'original', stage: 'Applied', at: nextAt() });
      const boardJob = {
        url: 'https://careers.fernwick.example/platform',
        readUrl: 'https://job-boards.greenhouse.io/fernwick/jobs/101',
        company: 'Fernwick',
        title: 'Senior front end engineer',
        read: true,
      };
      const refused = yield* act(addJobServer, {
        ...boardJob,
        id: 'stale',
        matchByName: true,
        at: nextAt(),
      }).pipe(Effect.flip);
      const db = yield* Database2.Database;
      const before = yield* Jobs.readJobs(db, org);
      // The board lists two separate requisitions with this title.
      yield* act(addJobServer, {
        ...boardJob,
        id: 'london',
        place: 'London',
        matchByName: false,
        at: nextAt(),
      });
      yield* act(addJobServer, {
        ...boardJob,
        id: 'paris',
        place: 'Paris',
        readUrl: 'https://job-boards.greenhouse.io/fernwick/jobs/102',
        matchByName: false,
        at: nextAt(),
      });
      return { refused, before, after: yield* Jobs.readJobs(db, org) };
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards()))),
  );
  expect(result.refused).toMatchObject({
    code: 'invalid-value',
    reason: 'This job is in your list already.',
  });
  expect(result.before.jobs).toHaveLength(1);
  expect(result.before.jobs[0]).toMatchObject({ id: 'original', stage: 'Applied' });
  expect(result.after.jobs.map(({ id }) => id).toSorted()).toEqual(['london', 'original', 'paris']);
});

test('an unreadable source link refuses the save before creating a job', async () => {
  const boards = Jobs2.fakeBoards();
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
      return { refusal, jobs: (yield* Jobs.readJobs(yield* Database2.Database, org)).jobs };
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  expect(result.refusal).toMatchObject({ code: 'invalid-value' });
  expect(result.jobs).toHaveLength(0);
  expect(boards.reads.size).toBe(0);
});

test('adding a Workday job link reads its detail endpoint without reading the board', async () => {
  const boards = Jobs2.fakeBoards();
  const path = Fixtures.workdayPath(platform.id);
  const url = Fixtures.workdayBoardUrl + path;
  boards.answer(url, Fixtures.workdayDetail({ ...platform, remote: true }));
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addJobServer, {
        id: 'w1',
        url: url.replace('/ExternalCareers', '/en-US/ExternalCareers'),
        read: true,
        at: nextAt(),
      });
      yield* runJobs;
      return yield* Jobs.readJobs(yield* Database2.Database, org);
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  expect(result.jobs[0]).toMatchObject({
    id: 'w1',
    source: 'link',
    url,
    readState: 'done',
    readProblem: '',
    title: platform.title,
    place: platform.place,
    posting: 'Run it.',
    workplace: 'Remote',
    employment: 'Full-time',
    postedAt: '2026-11-20T00:00:00.000Z',
    postingKey: `workday:brambleway.wd12.ExternalCareers:${path}`,
  });
  expect([...boards.reads.values()]).toEqual([1]);
  expect([...boards.reads.keys()][0]).toEndWith(path);
});

test('a pull and a read of one posting keep the time it went up and the details its board gives', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer(
    'https://jobs.lever.co/ottermile',
    Fixtures.leverJson('ottermile', [{ ...platform, remote: true }]),
  );
  boards.answer('https://jobs.ashbyhq.com/brindle', Fixtures.ashbyJson('brindle', [data]));
  boards.answer(
    'https://boards.greenhouse.io/fernwick',
    Fixtures.greenhouseJson('fernwick', [platform]),
  );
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
      return yield* Jobs.readJobs(yield* Database2.Database, org);
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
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
