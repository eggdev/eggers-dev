import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { indexDirectoryServer } from '@repo/jobs/commands/index-directory.server';
import { pullNowServer } from '@repo/jobs/commands/pull-now.server';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as IndexDirectory from '@repo/jobs/jobs/index-directory';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as ReadX from '@repo/jobs/jobs/read-x';
import * as RoutesServer from '@repo/jobs/runtime/routes.server';
import * as Catalog from '@repo/jobs/service/catalog';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import type { XPost } from '@repo/jobs/service/x-posts';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Jobs2 from '@repo/sync/service/jobs';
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
  baseLayer: Layer.Layer<R | JobBoards2.JobBoards, E>,
  clock: ReturnType<typeof makeManualClock>,
  times: number[],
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
      JobBoards2.JobBoards,
      JobBoards2.JobBoards.pipe(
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
  RoutesServer.readBoardOpeningsRoute.handle(
    HttpServerRequest.fromWeb(
      new Request(`http://api.test/openings?url=${encodeURIComponent(url)}`),
    ),
  );

test('indexDirectory, pullBoards, readPosting, readCatalog, and readX share a 1s per-DB Lever cadence', async () => {
  const boards = Jobs.fakeBoards();
  boards.answer(
    'https://jobs.lever.co/levdir',
    Fixtures.leverJson('levdir', [samplePosting('d1')]),
  );
  boards.answer(
    'https://jobs.lever.co/levwatch',
    Fixtures.leverJson('levwatch', [samplePosting('w1')]),
  );
  boards.answer(
    'https://jobs.lever.co/levpost',
    Fixtures.leverJson('levpost', [samplePosting('aa11')]),
  );
  boards.answer(
    'https://jobs.lever.co/levcat',
    Fixtures.leverJson('levcat', [samplePosting('c1')]),
  );
  boards.answer('https://jobs.lever.co/levx', Fixtures.leverJson('levx', [samplePosting('bb22')]));

  const directory = DirectoryBoards.directoryBoardsOf(
    'LevDir\tlevdir.example\tboard\tlever\tlevdir\thttps://jobs.lever.co/levdir',
    '',
  );
  const catalog = Catalog.catalogOf('lever\tlevcat\tLevCat');
  const x = Jobs.fakeX();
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
  const times: number[] = [];
  const observed = withObservedLeverBoards(
    Jobs.JobsTest(boards, undefined, { ...Jobs.noSources(), directory, catalog, x }),
    clock,
    times,
  );
  const queueJobs = [
    IndexDirectory.indexDirectoryBoards,
    PullBoards.pullBoards,
    readPosting,
  ] as const;

  await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.act(indexDirectoryServer, { at: Discovery.nextAt() });
      yield* Discovery.act(addCompanyServer, {
        id: 'cw',
        name: 'LevWatch',
        boardUrl: 'https://jobs.lever.co/levwatch',
        at: Discovery.nextAt(),
      });
      yield* Discovery.act(addJobServer, {
        id: 'j1',
        url: 'https://jobs.lever.co/levpost/aa11',
        read: true,
        at: Discovery.nextAt(),
      });
      let due = 1;
      while (due > 0) {
        due = yield* JobRunnerServer.runDueJobs<JobServicesOf<typeof queueJobs>>([...queueJobs], 1);
      }
      expect(times).toEqual([2, 1002, 2002]);
      yield* Discovery.prefer({ titleWords: ['software engineer'] });
      yield* Discovery.runOnce(ReadCatalog.readCatalog, 'cat-cadence');
      yield* Discovery.runOnce(ReadX.readX, 'x-cadence');
    }).pipe(Effect.provide(observed.layer), Effect.provideService(Clock.Clock, clock.clock)),
  );

  expect(times).toEqual([2, 1002, 2002, 3002, 4002]);
  expect(gapsAtLeast1s(times)).toBe(true);
  expect(observed.peak()).toBe(1);
});

test('concurrent watched Lever pulls serialize behind the per-DB 1s cadence gate', async () => {
  const boards = Jobs.fakeBoards('5 millis');
  boards.answer('https://jobs.lever.co/leva', Fixtures.leverJson('leva', [samplePosting('a1')]));
  boards.answer('https://jobs.lever.co/levb', Fixtures.leverJson('levb', [samplePosting('b1')]));

  const clock = makeManualClock(100);
  const times: number[] = [];
  const observed = withObservedLeverBoards(Jobs.JobsTest(boards), clock, times);

  await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.act(addCompanyServer, {
        id: 'ca',
        name: 'LevA',
        boardUrl: 'https://jobs.lever.co/leva',
        at: Discovery.nextAt(),
      });
      yield* Discovery.act(addCompanyServer, {
        id: 'cb',
        name: 'LevB',
        boardUrl: 'https://jobs.lever.co/levb',
        at: Discovery.nextAt(),
      });
      let due = 1;
      while (due > 0) {
        due = yield* JobRunnerServer.runDueJobs<JobServicesOf<[typeof PullBoards.pullBoards]>>(
          [PullBoards.pullBoards],
          1,
        );
      }
      times.length = 0;
      yield* Discovery.act(pullNowServer, { at: Discovery.nextAt() });
      yield* JobRunnerServer.runDueJobs<JobServicesOf<[typeof PullBoards.pullBoards]>>(
        [PullBoards.pullBoards],
        1,
      );
    }).pipe(Effect.provide(observed.layer), Effect.provideService(Clock.Clock, clock.clock)),
  );

  expect(times).toHaveLength(2);
  expect(gapsAtLeast1s(times)).toBe(true);
  expect(observed.peak()).toBe(1);
});

test('pullBoards evicts queued Lever wait before 240s on manual clock behind 26 8.5s reads', async () => {
  const boards = Jobs.fakeBoards();
  const liveUrls = globalThis.Array.from(
    { length: 26 },
    (_, i) => `https://jobs.lever.co/lev${String(i + 1).padStart(2, '0')}`,
  );
  for (const url of liveUrls) {
    boards.answer(
      url,
      Fixtures.leverJson(url.slice(url.lastIndexOf('/') + 1), [samplePosting('p1')]),
    );
  }
  boards.answer(
    'https://jobs.lever.co/levwatch',
    Fixtures.leverJson('levwatch', [samplePosting('w1')]),
  );
  const clock = makeManualClock(0);
  const times: number[] = [];
  const enqueued: { id: string; name: string; at: number }[] = [];
  const baseLayer = Layer.provideMerge(
    Layer.merge(
      Layer.effect(
        JobBoards2.JobBoards,
        JobBoards2.JobBoards.pipe(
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
        Jobs2.Outbox,
        Jobs2.Outbox.pipe(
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
    Layer.merge(Actor.ActorsTest(), Jobs.JobsTest(boards)),
  );
  const observed = withObservedLeverBoards(baseLayer, clock, times);
  const res = await Effect.runPromise(
    Effect.gen(function* () {
      yield* Discovery.act(addCompanyServer, {
        id: 'cw',
        name: 'LevWatch',
        boardUrl: 'https://jobs.lever.co/levwatch',
        at: Discovery.nextAt(),
      });
      const liveFibers = yield* Effect.all(liveUrls.map((u) => Effect.forkChild(openBoard(u))));
      yield* flushMacro();
      let pullAt: number | undefined;
      yield* PullBoards.pullBoards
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
        e.id === `jobs/pull-more:${Discovery.org}:cw:pull-man-26` &&
        e.name === BoardOpenings.pullBoardsJob.name &&
        e.at === 209_000,
    ),
  ).toBe(true);
  expect(times).toHaveLength(26);
  expect(gapsAtLeast1s(times)).toBe(true);
  expect(observed.peak()).toBe(1);
});
