import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import { pullNowServer } from '@repo/jobs/commands/pull-now.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { companyHiringContextOf } from '@repo/jobs/repo/company-context';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import type { FakePosting } from '@repo/jobs/testing/fixtures';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect, Layer } from 'effect';

const org = Actor.testActor.organizationId;
const fernwick = 'https://boards.greenhouse.io/fernwick';
const ottermile = 'https://jobs.lever.co/ottermile';

const platform: FakePosting = {
  id: '101',
  title: 'Platform Engineer',
  place: 'Oslo, Norway',
  html: '<p>Run the platform.</p>',
};
const data: FakePosting = {
  id: '102',
  title: 'Data Engineer',
  place: 'Remote',
  html: '<p>Keep the data clean.</p>',
};
const sales: FakePosting = {
  id: '103',
  title: 'Account Executive',
  place: 'Oslo, Norway',
  html: '<p>Sell maps.</p>',
};

let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 10, 21, 12, 0, stamp++)).toISOString();

/** Runs a command the way the sync server does: its server change inside a commit. */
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

const stored = Effect.gen(function* () {
  return yield* Jobs.readJobs(yield* Database2.Database, org);
});

test('a watched Workday board pulls matching postings and keeps their IDs on a second pull', async () => {
  const boards = Jobs2.fakeBoards();
  const url = Fixtures.workdayBoardUrl;
  const postingUrl = url + Fixtures.workdayPath(platform.id);
  boards.answer(url, Fixtures.workdayPage([platform, sales]));
  boards.answer(postingUrl, Fixtures.workdayDetail(platform));
  const [first, second, context] = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(editPreferencesServer, { titleWords: ['engineer'], at: nextAt() });
      yield* act(addCompanyServer, {
        id: 'w1',
        name: 'Brambleway',
        boardUrl: url.replace('/ExternalCareers', '/en-US/ExternalCareers'),
        at: nextAt(),
      });
      yield* runJobs;
      const firstPull = yield* stored;
      yield* act(pullNowServer, { at: nextAt() });
      yield* runJobs;
      const secondPull = yield* stored;
      const hiringContext = yield* companyHiringContextOf(
        yield* Database2.Database,
        org,
        {
          company: '',
          url: 'https://brambleway.example/careers/engineer',
          postingKey: firstPull.jobs[0]?.postingKey ?? '',
        },
        Date.parse(nextAt()),
      );
      return [firstPull, secondPull, hiringContext] as const;
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  expect(first.companies[0]).toMatchObject({
    boardUrl: url,
    lastPostingCount: 2,
    lastKeptCount: 1,
    lastProblem: '',
  });
  expect(first.jobs[0]).toMatchObject({
    title: platform.title,
    company: 'Brambleway',
    url: postingUrl,
    postedAt: '2026-11-20T00:00:00.000Z',
    posting: 'Run the platform.',
    workplace: 'On-site',
    postingKey: `workday:brambleway.wd12.ExternalCareers:${Fixtures.workdayPath(platform.id)}`,
  });
  expect(first.jobs).toHaveLength(1);
  expect(second.jobs.map(({ id }) => id)).toEqual(first.jobs.map(({ id }) => id));
  expect(context).toBe('2 active openings (1 software). Other roles: Account Executive');
});

test('a pull keeps the postings that suit, never duplicates one, keeps a closed job closed and never brings back a deleted one', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer(fernwick, Fixtures.greenhouseJson('fernwick', [platform, data, sales]));
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(editPreferencesServer, { titleWords: ['engineer'], at: nextAt() });
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Fernwick',
        boardUrl: fernwick,
        at: nextAt(),
      });
      // Adding a company asks for a read of its board.
      yield* runJobs;
      const first = yield* stored;
      const platformJob = first.jobs.find((job) => job.title === 'Platform Engineer');
      const dataJob = first.jobs.find((job) => job.title === 'Data Engineer');
      yield* act(setStageServer, { id: platformJob?.id ?? '', stage: 'Closed', at: nextAt() });
      yield* act(deleteJobServer, { id: dataJob?.id ?? '' });
      yield* act(pullNowServer, { at: nextAt() });
      const running = (yield* stored).pull;
      yield* runJobs;
      const second = yield* stored;
      return { first, running, second };
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  expect(result.first.jobs.map((job) => [job.title, job.stage, job.source]).toSorted()).toEqual([
    ['Data Engineer', 'Found', 'pull'],
    ['Platform Engineer', 'Found', 'pull'],
  ]);
  expect(result.first.companies[0]).toMatchObject({
    lastPostingCount: 3,
    lastKeptCount: 2,
    lastProblem: '',
  });
  expect(result.first.jobs.find((job) => job.id === 'pull:greenhouse:fernwick:101')?.posting).toBe(
    'Run the platform.',
  );
  expect(result.running).toMatchObject({ running: true });
  expect(result.second.jobs.map((job) => [job.title, job.stage])).toEqual([
    ['Platform Engineer', 'Closed'],
  ]);
  expect(result.second.pull).toMatchObject({ running: false });
  expect(boards.reads.get('greenhouse:fernwick')).toBe(2);
});

test('a posting that leaves its board is no longer listed, and comes back listed', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer(ottermile, Fixtures.leverJson('ottermile', [platform, data]));
  const [gone, back] = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Ottermile',
        boardUrl: ottermile,
        at: nextAt(),
      });
      yield* runJobs;
      boards.answer(ottermile, Fixtures.leverJson('ottermile', [platform]));
      yield* act(pullNowServer, { at: nextAt() });
      yield* runJobs;
      const afterGone = yield* stored;
      boards.answer(ottermile, Fixtures.leverJson('ottermile', [platform, data]));
      yield* act(pullNowServer, { at: nextAt() });
      yield* runJobs;
      return [afterGone, yield* stored] as const;
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  expect(gone.jobs.map((job) => [job.title, job.listed]).toSorted()).toEqual([
    ['Data Engineer', false],
    ['Platform Engineer', true],
  ]);
  expect(back.jobs.every((job) => job.listed)).toBe(true);
  expect(back.jobs).toHaveLength(2);
});

test('a board that cannot be read says why, keeps its jobs, and does not stop the other boards', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer(fernwick, Fixtures.greenhouseJson('fernwick', [platform]));
  boards.answer(ottermile, Fixtures.leverJson('ottermile', [data]));
  const after = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Fernwick',
        boardUrl: fernwick,
        at: nextAt(),
      });
      yield* act(addCompanyServer, {
        id: 'c2',
        name: 'Ottermile',
        boardUrl: ottermile,
        at: nextAt(),
      });
      yield* runJobs;
      boards.fail(fernwick, 'no-answer');
      boards.answer(ottermile, Fixtures.leverJson('ottermile', [data, sales]));
      yield* act(pullNowServer, { at: nextAt() });
      yield* runJobs;
      return yield* stored;
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  const [fern, otter] = after.companies;
  expect(fern).toMatchObject({ lastProblem: 'no-answer', lastPostingCount: 1, lastKeptCount: 1 });
  expect(fern?.lastReadAt).not.toBe('');
  expect(otter).toMatchObject({ lastProblem: '', lastPostingCount: 2 });
  expect(after.jobs.map((job) => job.title).toSorted()).toEqual([
    'Account Executive',
    'Data Engineer',
    'Platform Engineer',
  ]);
});

test('a link that is gone, and an answer of the wrong shape, each name their problem', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer(fernwick, { jobs: 'not a list' });
  const after = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Fernwick',
        boardUrl: fernwick,
        at: nextAt(),
      });
      yield* act(addCompanyServer, {
        id: 'c2',
        name: 'Ottermile',
        boardUrl: ottermile,
        at: nextAt(),
      });
      yield* runJobs;
      return yield* stored;
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  expect(after.companies.map((company) => company.lastProblem)).toEqual(['unreadable', 'gone']);
});

test('the hourly schedule pulls each organization that watches a company, once an hour', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer('https://jobs.ashbyhq.com/brindle', Fixtures.ashbyJson('brindle', [platform]));
  const after = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Brindle',
        boardUrl: 'https://jobs.ashbyhq.com/brindle',
        at: nextAt(),
      });
      yield* runJobs;
      // The pull asks for the rating of the jobs it found; the model is not connected, so none runs.
      yield* runJobs;
      yield* act(deleteJobServer, { id: 'pull:ashby:brindle:101' });
      // Two asks in one hour are one job.
      yield* JobRunnerServer.askForScheduledJobs([PullBoards.pullBoardsHourly]);
      yield* JobRunnerServer.askForScheduledJobs([PullBoards.pullBoardsHourly]);
      const ran = yield* runJobs;
      return { ran, state: yield* stored };
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  expect(after.ran).toBe(1);
  expect(boards.reads.get('ashby:brindle')).toBe(2);
  expect(after.state.jobs).toEqual([]);
  expect(after.state.pull).toMatchObject({ running: false });
});

test('a job added from a posting link is read by the server; a typed job keeps what the owner typed', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer(fernwick, Fixtures.greenhouseJson('fernwick', [platform]));
  const after = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addJobServer, {
        id: 'j1',
        url: `${fernwick}/jobs/101`,
        read: true,
        company: 'Fernwick Maps',
        at: nextAt(),
      });
      yield* act(addJobServer, {
        id: 'j2',
        url: 'https://careers.quillby.example/roles/7',
        read: false,
        company: 'Quillby',
        title: 'Staff Engineer',
        posting: 'Lead the build.',
        at: nextAt(),
      });
      yield* act(addJobServer, { id: 'j3', url: `${fernwick}/jobs/999`, read: true, at: nextAt() });
      const reading = (yield* stored).jobs.find((job) => job.id === 'j1')?.readState;
      yield* runJobs;
      // A pull of the same board finds the posting and does not add it twice.
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Fernwick',
        boardUrl: fernwick,
        at: nextAt(),
      });
      yield* runJobs;
      return { reading, state: yield* stored };
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  const byId = new Map(after.state.jobs.map((job) => [job.id, job]));
  expect(after.reading).toBe('reading');
  expect(byId.get('j1')).toMatchObject({
    company: 'Fernwick Maps',
    title: 'Platform Engineer',
    place: 'Oslo, Norway',
    posting: 'Run the platform.',
    source: 'link',
    readState: 'done',
    postingKey: 'greenhouse:fernwick:101',
  });
  expect(byId.get('j2')).toMatchObject({ source: 'typed', readState: 'done', postingKey: '' });
  expect(byId.get('j3')).toMatchObject({ readState: 'failed', readProblem: 'unreadable' });
  expect(after.state.jobs).toHaveLength(3);
});

test('the server refuses an unsupported board, a second watch of one board, and a duplicate posting', async () => {
  const boards = Jobs2.fakeBoards();
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const unsupported = yield* act(addCompanyServer, {
        id: 'c0',
        name: 'Elsewhere',
        boardUrl: 'https://careers.elsewhere.example',
        at: nextAt(),
      }).pipe(Effect.flip);
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Fernwick',
        boardUrl: fernwick,
        at: nextAt(),
      });
      const twice = yield* act(addCompanyServer, {
        id: 'c2',
        name: 'Fernwick again',
        boardUrl: 'job-boards.greenhouse.io/fernwick',
        at: nextAt(),
      }).pipe(Effect.flip);
      yield* act(addJobServer, { id: 'j1', url: `${fernwick}/jobs/5`, read: true, at: nextAt() });
      const duplicate = yield* act(addJobServer, {
        id: 'j2',
        url: 'https://careers.fernwick.example/jobs/five',
        readUrl: 'https://job-boards.greenhouse.io/fernwick/jobs/5',
        read: true,
        at: nextAt(),
      }).pipe(Effect.flip);
      return [unsupported, twice, duplicate].map((error) =>
        error !== null && typeof error === 'object' && 'reason' in error
          ? String(error.reason)
          : '',
      );
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  expect(outcome[0]).toContain('Greenhouse, Lever, Ashby or Workday');
  expect(outcome[1]).toContain('You watch this job board already.');
  expect(outcome[2]).toContain('This job is in your list already.');
});

test('a large board commits in parts under the row limit of the log', async () => {
  const boards = Jobs2.fakeBoards();
  // 150 postings at the cap of 20,000 characters: some 3 MB, past the 2 MB of one row.
  const many = globalThis.Array.from({ length: 150 }, (_, index) => ({
    id: String(1000 + index),
    title: `Platform Engineer ${index}`,
    place: 'Remote',
    html: `<p>${'Run the platform. '.repeat(1200)}</p>`,
  }));
  boards.answer(fernwick, Fixtures.greenhouseJson('fernwick', many));
  const after = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Fernwick',
        boardUrl: fernwick,
        at: nextAt(),
      });
      yield* runJobs;
      return yield* stored;
    }).pipe(Effect.provide(Jobs2.JobsTest(boards))),
  );
  expect(after.companies[0]).toMatchObject({
    lastProblem: '',
    lastPostingCount: 150,
    lastKeptCount: 150,
  });
  expect(after.jobs).toHaveLength(150);
  // The jobs hold more than one row of the log could.
  expect(after.jobs.reduce((sum, job) => sum + job.posting.length, 0)).toBeGreaterThan(2_500_000);
}, 60_000);

test('a pull that fails for one company keeps its problem, and the other companies go on', async () => {
  const boards = Jobs2.fakeBoards();
  boards.answer(fernwick, Fixtures.greenhouseJson('fernwick', [platform]));
  boards.answer(ottermile, Fixtures.leverJson('ottermile', [data]));
  // The read of one board dies, as a fault past the read would.
  const live = Effect.runSync(
    Effect.gen(function* () {
      return yield* JobBoards2.JobBoards;
    }).pipe(Effect.provide(boards.layer)),
  );
  const dying = Layer.succeed(JobBoards2.JobBoards)({
    readBoard: (board) =>
      board.provider === 'lever'
        ? Effect.die(new Error('The parser broke.'))
        : live.readBoard(board),
    readPosting: live.readPosting,
  });
  const after = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addCompanyServer, {
        id: 'c1',
        name: 'Fernwick',
        boardUrl: fernwick,
        at: nextAt(),
      });
      yield* act(addCompanyServer, {
        id: 'c2',
        name: 'Ottermile',
        boardUrl: ottermile,
        at: nextAt(),
      });
      yield* runJobs;
      return yield* stored;
    }).pipe(Effect.provide(Jobs2.JobsTest({ ...boards, layer: dying }))),
  );
  const [fern, otter] = after.companies;
  expect(fern).toMatchObject({ lastProblem: '', lastPostingCount: 1 });
  expect(otter?.lastProblem).toBe('unreadable');
  expect(otter?.lastReadAt).not.toBe('');
  expect(after.jobs.map((job) => job.title)).toEqual(['Platform Engineer']);
});
