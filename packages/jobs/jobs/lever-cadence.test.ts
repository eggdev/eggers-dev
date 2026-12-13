import { expect, test } from 'bun:test';

import { ActorsTest } from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { indexDirectoryServer } from '@repo/jobs/commands/index-directory.server';
import { pullNowServer } from '@repo/jobs/commands/pull-now.server';
import { pullBoardsJob } from '@repo/jobs/contract/board-openings';
import { indexDirectoryBoards } from '@repo/jobs/jobs/index-directory';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { readCatalog } from '@repo/jobs/jobs/read-catalog';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { readX } from '@repo/jobs/jobs/read-x';
import { readBoardOpeningsRoute } from '@repo/jobs/runtime/routes.server';
import { catalogOf } from '@repo/jobs/service/catalog';
import { directoryBoardsOf } from '@repo/jobs/service/directory-boards';
import { JobBoards } from '@repo/jobs/service/job-boards';
import type { XPost } from '@repo/jobs/service/x-posts';
import { act, nextAt, org, prefer, runOnce } from '@repo/jobs/testing/discovery';
import { leverJson } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards, fakeX, noSources } from '@repo/jobs/testing/jobs';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Outbox } from '@repo/sync/service/jobs';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Clock, Duration, Effect, Fiber, Layer } from 'effect';
import { HttpServerRequest } from 'effect/http';

const liveClock = Effect.runSync(Clock.Clock);

function makeManualClock(startMs: number) {
  let nowMs = startMs;
  const ns = () => BigInt(nowMs) * 1_000_000n;
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => nowMs,
    currentTimeMillis: Effect.sync(() => nowMs),
    currentTimeNanosUnsafe: ns,
    currentTimeNanos: Effect.sync(ns),
    monotonicTimeNanosUnsafe: ns,
    monotonicTimeNanos: Effect.sync(ns),
    sleep: (d) =>
      Duration.toMillis(d) === 1000
        ? Effect.sync(() => {
            nowMs += 1000;
          })
        : liveClock.sleep(d),
  };
  return { clock, nowMs: () => nowMs, advance: (ms: number) => (nowMs += ms) };
}

function withObservedLeverBoards<E, R>(
  baseLayer: Layer.Layer<R | JobBoards, E>,
  clock: ReturnType<typeof makeManualClock>,
  times: Array<number>,
) {
  let inFlight = 0;
  let peakAtOnce = 0;
  const observe = <A, Err>(provider: string, run: () => Effect.Effect<A, Err>) =>
    provider === 'lever'
      ? Effect.acquireUseRelease(
          Effect.sync(() => {
            inFlight += 1;
            peakAtOnce = Math.max(peakAtOnce, inFlight);
            times.push(clock.nowMs());
          }),
          () => run(),
          () =>
            Effect.sync(() => {
              inFlight -= 1;
            }),
        )
      : run();
  const layer = Layer.provideMerge(
    Layer.effect(
      JobBoards,
      JobBoards.pipe(
        Effect.map((inner) => ({
          readBoard: (board, keep) => observe(board.provider, () => inner.readBoard(board, keep)),
          readPosting: (board) => observe(board.provider, () => inner.readPosting(board)),
        })),
      ),
    ),
    baseLayer,
  );
  return { layer, peak: () => peakAtOnce };
}

const samplePosting = (id: string) => ({
  id,
  title: 'Senior Software Engineer',
  place: 'Remote',
  html: '<p>Build TypeScript backends.</p>',
});

const gapsAtLeast1s = (times: ReadonlyArray<number>) =>
  times.slice(1).every((ts, i) => ts - (times[i] ?? 0) >= 1000);

const flushMacro = () =>
  Effect.promise(
    () =>
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), 0);
      }),
  );

const openBoard = (url: string) =>
  readBoardOpeningsRoute.handle(
    HttpServerRequest.fromWeb(
      new Request(`http://api.test/openings?url=${encodeURIComponent(url)}`),
    ),
  );

test('indexDirectory, pullBoards, readPosting, readCatalog, and readX share a 1s per-DB Lever cadence', async () => {
  const boards = fakeBoards();
  boards.answer('https://jobs.lever.co/levdir', leverJson('levdir', [samplePosting('d1')]));
  boards.answer('https://jobs.lever.co/levwatch', leverJson('levwatch', [samplePosting('w1')]));
  boards.answer('https://jobs.lever.co/levpost', leverJson('levpost', [samplePosting('aa11')]));
  boards.answer('https://jobs.lever.co/levcat', leverJson('levcat', [samplePosting('c1')]));
  boards.answer('https://jobs.lever.co/levx', leverJson('levx', [samplePosting('bb22')]));

  const directory = directoryBoardsOf(
    'LevDir\tlevdir.example\tboard\tlever\tlevdir\thttps://jobs.lever.co/levdir',
    '',
  );
  const catalog = catalogOf('lever\tlevcat\tLevCat');
  const x = fakeX();
  const post: XPost = {
    id: '1900000000000000001',
    text: 'Apply here https://jobs.lever.co/levx/bb22',
    createdAt: '2026-12-12T10:00:00.000Z',
    authorName: 'Poster',
    username: 'poster',
    links: ['https://jobs.lever.co/levx/bb22'],
  };
  x.setPosts([post]);

  const clock = makeManualClock(2);
  const times: Array<number> = [];
  const observed = withObservedLeverBoards(
    JobsTest(boards, undefined, { ...noSources(), directory, catalog, x }),
    clock,
    times,
  );
  const queueJobs = [indexDirectoryBoards, pullBoards, readPosting] as const;

  await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(indexDirectoryServer, { at: nextAt() });
      yield* act(addCompanyServer, {
        id: 'cw',
        name: 'LevWatch',
        boardUrl: 'https://jobs.lever.co/levwatch',
        at: nextAt(),
      });
      yield* act(addJobServer, {
        id: 'j1',
        url: 'https://jobs.lever.co/levpost/aa11',
        read: true,
        at: nextAt(),
      });
      let due = 1;
      while (due > 0) {
        due = yield* runDueJobs<JobServicesOf<typeof queueJobs>>([...queueJobs], 1);
      }
      expect(times).toEqual([2, 1002, 2002]);
      yield* prefer({ titleWords: ['software engineer'] });
      yield* runOnce(readCatalog, 'cat-cadence');
      yield* runOnce(readX, 'x-cadence');
    }).pipe(Effect.provide(observed.layer), Effect.provideService(Clock.Clock, clock.clock)),
  );

  expect(times).toEqual([2, 1002, 2002, 3002, 4002]);
  expect(gapsAtLeast1s(times)).toBe(true);
  expect(observed.peak()).toBe(1);
});

test('concurrent watched Lever pulls serialize behind the per-DB 1s cadence gate', async () => {
  const boards = fakeBoards('5 millis');
  boards.answer('https://jobs.lever.co/leva', leverJson('leva', [samplePosting('a1')]));
  boards.answer('https://jobs.lever.co/levb', leverJson('levb', [samplePosting('b1')]));

  const clock = makeManualClock(100);
  const times: Array<number> = [];
  const observed = withObservedLeverBoards(JobsTest(boards), clock, times);

  await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addCompanyServer, {
        id: 'ca',
        name: 'LevA',
        boardUrl: 'https://jobs.lever.co/leva',
        at: nextAt(),
      });
      yield* act(addCompanyServer, {
        id: 'cb',
        name: 'LevB',
        boardUrl: 'https://jobs.lever.co/levb',
        at: nextAt(),
      });
      let due = 1;
      while (due > 0) {
        due = yield* runDueJobs<JobServicesOf<[typeof pullBoards]>>([pullBoards], 1);
      }
      times.length = 0;
      yield* act(pullNowServer, { at: nextAt() });
      yield* runDueJobs<JobServicesOf<[typeof pullBoards]>>([pullBoards], 1);
    }).pipe(Effect.provide(observed.layer), Effect.provideService(Clock.Clock, clock.clock)),
  );

  expect(times).toHaveLength(2);
  expect(gapsAtLeast1s(times)).toBe(true);
  expect(observed.peak()).toBe(1);
});

test('pullBoards evicts queued Lever wait before 240s on manual clock behind 26 8.5s reads', async () => {
  const boards = fakeBoards();
  const liveUrls = Array.from(
    { length: 26 },
    (_, i) => `https://jobs.lever.co/lev${String(i + 1).padStart(2, '0')}`,
  );
  for (const url of liveUrls) {
    boards.answer(url, leverJson(url.slice(url.lastIndexOf('/') + 1), [samplePosting('p1')]));
  }
  boards.answer('https://jobs.lever.co/levwatch', leverJson('levwatch', [samplePosting('w1')]));
  const clock = makeManualClock(0);
  const times: Array<number> = [];
  const enqueued: Array<{ id: string; name: string; at: number }> = [];
  const baseLayer = Layer.provideMerge(
    Layer.merge(
      Layer.effect(
        JobBoards,
        JobBoards.pipe(
          Effect.map((inner) => ({
            ...inner,
            readBoard: (board, keep) =>
              flushMacro().pipe(
                Effect.andThen(() => {
                  clock.advance(8500);
                  return inner.readBoard(board, keep);
                }),
              ),
          })),
        ),
      ),
      Layer.effect(
        Outbox,
        Outbox.pipe(
          Effect.map((inner) => ({
            ...inner,
            enqueue: (db, job, payload, options) => {
              enqueued.push({ id: options.id, name: job.name, at: clock.nowMs() });
              return inner.enqueue(db, job, payload, options);
            },
          })),
        ),
      ),
    ),
    Layer.merge(ActorsTest(), JobsTest(boards)),
  );
  const observed = withObservedLeverBoards(baseLayer, clock, times);
  const res = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addCompanyServer, {
        id: 'cw',
        name: 'LevWatch',
        boardUrl: 'https://jobs.lever.co/levwatch',
        at: nextAt(),
      });
      const liveFibers = yield* Effect.all(liveUrls.map((u) => Effect.forkChild(openBoard(u))));
      yield* flushMacro();
      let pullAt: number | undefined;
      yield* pullBoards
        .execute(
          { companyId: '' },
          {
            jobId: 'pull-man-26',
            organizationId: null,
            attempt: 1,
            commit: () => Effect.die(new Error('pullBoards commits through commitAsSystem.')),
          },
        )
        .pipe(Effect.ensuring(Effect.sync(() => (pullAt = clock.nowMs()))));
      yield* Fiber.joinAll(liveFibers);
      return { pullAt, endAt: clock.nowMs() };
    }).pipe(Effect.provide(observed.layer), Effect.provideService(Clock.Clock, clock.clock)),
  );
  expect(res.pullAt).toBe(209_000);
  expect(res.endAt).toBe(246_000);
  expect(boards.reads.get('lever:levwatch')).toBeUndefined();
  expect(
    enqueued.some(
      (e) =>
        e.id === `jobs/pull-more:${org}:cw:pull-man-26` &&
        e.name === pullBoardsJob.name &&
        e.at === 209_000,
    ),
  ).toBe(true);
  expect(times).toHaveLength(26);
  expect(gapsAtLeast1s(times)).toBe(true);
  expect(observed.peak()).toBe(1);
});
