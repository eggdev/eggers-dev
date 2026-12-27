import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as Sources from '@repo/jobs/contract/sources';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import * as Catalog from '@repo/jobs/service/catalog';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import * as Clocks from '@repo/jobs/testing/clocks';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as EventLog2 from '@repo/sync/service/event-log';
import * as Jobs2 from '@repo/sync/service/jobs';
import { Clock, Deferred, Effect, Fiber, Layer } from 'effect';

const {
  driveMono: driveVirtual,
  flushMacro,
  forkTimed,
  gapsAtLeast1s,
  makeMonoWallClock: makeVirtualClock,
  openBoard,
  runPull,
} = Clocks;

const posting = (id: string) => ({
  id,
  title: 'Senior Software Engineer',
  place: 'Remote',
  html: '<p>Build TypeScript backends.</p>',
});

const watchFor = (organizationId: string, id: string, name: string, boardUrl: string) =>
  EventLog2.EventLog.pipe(
    Effect.flatMap((log) =>
      log.commit(organizationId, `watch:${organizationId}:${id}`, (tx) =>
        addCompanyServer.run(
          { id, name, boardUrl, at: Discovery.nextAt() },
          { db: tx, actor: { userId: Actor.testActor.userId, organizationId } },
        ),
      ),
    ),
  );

type BoardRead = JobBoards2.JobBoards['Service']['readBoard'];

function withInstrumented<E, R>(
  baseLayer: Layer.Layer<R | JobBoards2.JobBoards | Jobs2.Outbox, E>,
  clock: { readonly monoMs: () => number },
  times: number[],
  wrapRead?: (
    board: Parameters<BoardRead>[0],
    keep: Parameters<BoardRead>[1],
    innerRead: BoardRead,
  ) => ReturnType<BoardRead>,
) {
  let inFlight = 0;
  let peakAtOnce = 0;
  const enqueued: { id: string; name: string; organizationId: string | null; at: number }[] = [];
  const instrumentedBoards = Layer.effect(
    JobBoards2.JobBoards,
    JobBoards2.JobBoards.pipe(
      Effect.map((inner) => ({
        ...inner,
        readBoard: (board, keep) => {
          const baseRun = wrapRead
            ? wrapRead(board, keep, inner.readBoard)
            : inner.readBoard(board, keep);
          return board.provider === 'lever'
            ? Effect.acquireUseRelease(
                Effect.sync(() => {
                  inFlight += 1;
                  peakAtOnce = Math.max(peakAtOnce, inFlight);
                  times.push(clock.monoMs());
                }),
                () => baseRun,
                () =>
                  Effect.sync(() => {
                    inFlight -= 1;
                  }),
              )
            : baseRun;
        },
      })),
    ),
  );
  const instrumentedOutbox = Layer.effect(
    Jobs2.Outbox,
    Jobs2.Outbox.pipe(
      Effect.map((inner) => ({
        ...inner,
        enqueue: (db, job, payload, options) => {
          enqueued.push({
            id: options.id,
            name: job.name,
            organizationId: options.organizationId,
            at: clock.monoMs(),
          });
          return inner.enqueue(db, job, payload, options);
        },
      })),
    ),
  );
  return {
    layer: Layer.provideMerge(Layer.merge(instrumentedBoards, instrumentedOutbox), baseLayer),
    peak: () => peakAtOnce,
    enqueued,
  };
}

test('pacedBoardReadIfBudget checks headroom before queuing when gate is busy at 209.5 s', async () => {
  const boards = Jobs.fakeBoards();
  boards.answer('https://boards.greenhouse.io/ghslow', Fixtures.greenhouseJson('ghslow', []));
  boards.answer('https://jobs.lever.co/levwatch', Fixtures.leverJson('levwatch', [posting('w1')]));
  for (const name of ['lev1', 'lev2', 'lev3', 'lev4']) {
    boards.answer(`https://jobs.lever.co/${name}`, Fixtures.leverJson(name, [posting(name)]));
  }
  const vClock = makeVirtualClock(0);
  const times: number[] = [];
  let ghslowDone = false;
  const liveReady = Deferred.makeUnsafe<null>();
  const instrumented = withInstrumented(
    Layer.merge(Actor.ActorsTest(), Jobs.JobsTest(boards)),
    vClock,
    times,
    (board, keep, innerRead) =>
      board.name === 'ghslow'
        ? Effect.sleep('209500 millis').pipe(
            Effect.andThen(Effect.sync(() => (ghslowDone = true))),
            Effect.andThen(Deferred.await(liveReady)),
            Effect.andThen(() => innerRead(board, keep)),
          )
        : Effect.andThen(Effect.sleep('8500 millis'), () => innerRead(board, keep)),
  );

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* watchFor('org-a', 'ca', 'GhSlow', 'https://boards.greenhouse.io/ghslow');
      yield* watchFor('org-b', 'cb', 'LevWatch', 'https://jobs.lever.co/levwatch');
      const pullTask = yield* forkTimed(vClock, runPull('pull-209500'));
      let liveTask: typeof pullTask | undefined;
      yield* driveVirtual(
        vClock,
        () => pullTask.doneAt() !== undefined && liveTask?.doneAt() !== undefined,
        () =>
          Effect.gen(function* () {
            if (ghslowDone && !liveTask) {
              const liveFibers = yield* Effect.all(
                ['lev1', 'lev2', 'lev3', 'lev4'].map((n) =>
                  Effect.forkChild(openBoard(`https://jobs.lever.co/${n}`)),
                ),
              );
              liveTask = yield* forkTimed(vClock, Fiber.joinAll(liveFibers).pipe(Effect.asVoid));
              yield* flushMacro();
              yield* Deferred.succeed(liveReady, null);
            }
          }),
      );
      yield* Fiber.join(pullTask.fiber);
      if (liveTask) {
        yield* Fiber.join(liveTask.fiber);
      }
      return { pullDoneAt: pullTask.doneAt(), liveEndAt: vClock.monoMs() };
    }).pipe(Effect.provide(instrumented.layer), Effect.provideService(Clock.Clock, vClock.clock)),
  );

  expect(result.pullDoneAt).toBe(209_500);
  expect(result.liveEndAt).toBe(246_500);
  expect(boards.reads.get('lever:levwatch')).toBeUndefined();
  expect(instrumented.enqueued).toContainEqual({
    id: 'jobs/pull-more:org-b:cb:pull-209500',
    name: BoardOpenings.pullBoardsJob.name,
    organizationId: 'org-b',
    at: 209_500,
  });
  expect(times).toEqual([209_500, 219_000, 228_500, 238_000]);
  expect(instrumented.peak()).toBe(1);
});

test('pullBoards bounds wait behind 26 8.5s reads and both budgeted jobs defer behind a 250s hung read', async () => {
  const boards = Jobs.fakeBoards('8500 millis');
  const liveUrls = globalThis.Array.from(
    { length: 26 },
    (_, i) => `https://jobs.lever.co/lev${String(i + 1).padStart(2, '0')}`,
  );
  for (const url of liveUrls) {
    boards.answer(url, Fixtures.leverJson(url.slice(url.lastIndexOf('/') + 1), [posting('p1')]));
  }
  boards.answer('https://jobs.lever.co/levwatch', Fixtures.leverJson('levwatch', [posting('w1')]));
  const vClock = makeVirtualClock(0);
  const times: number[] = [];
  const observed = withInstrumented(
    Layer.merge(Actor.ActorsTest(), Jobs.JobsTest(boards)),
    vClock,
    times,
  );

  const res26 = await Effect.runPromise(
    Effect.gen(function* () {
      yield* watchFor(Discovery.org, 'cw', 'LevWatch', 'https://jobs.lever.co/levwatch');
      const liveFibers = yield* Effect.all(liveUrls.map((u) => Effect.forkChild(openBoard(u))));
      yield* flushMacro();
      const pullTask = yield* forkTimed(vClock, runPull('pull-26'));
      const liveTask = yield* forkTimed(vClock, Fiber.joinAll(liveFibers));
      yield* driveVirtual(
        vClock,
        () => pullTask.doneAt() !== undefined && liveTask.doneAt() !== undefined,
      );
      yield* Fiber.joinAll([pullTask.fiber, liveTask.fiber]);
      return { pullDoneAt: pullTask.doneAt(), liveEndAt: vClock.monoMs() };
    }).pipe(Effect.provide(observed.layer), Effect.provideService(Clock.Clock, vClock.clock)),
  );

  expect(res26.pullDoneAt).toBeLessThanOrEqual(210_000);
  expect(res26.liveEndAt).toBe(246_000);
  expect(boards.reads.get('lever:levwatch')).toBeUndefined();
  expect(observed.enqueued).toContainEqual({
    id: `jobs/pull-more:${Discovery.org}:cw:pull-26`,
    name: BoardOpenings.pullBoardsJob.name,
    organizationId: Discovery.org,
    at: res26.pullDoneAt ?? -1,
  });
  expect(times).toHaveLength(26);
  expect(gapsAtLeast1s(times)).toBe(true);
  expect(observed.peak()).toBe(1);

  const boards2 = Jobs.fakeBoards();
  for (const name of ['levhung', 'levwatch', 'levcat', 'levafter']) {
    boards2.answer(`https://jobs.lever.co/${name}`, Fixtures.leverJson(name, [posting(name)]));
  }
  const vClock2 = makeVirtualClock(0);
  const times2: number[] = [];
  const hungLayer = withInstrumented(
    Layer.merge(
      Actor.ActorsTest(),
      Jobs.JobsTest(boards2, undefined, {
        ...Jobs.noSources(),
        catalog: Catalog.catalogOf('lever\tlevcat\tLevCat'),
      }),
    ),
    vClock2,
    times2,
    (board, keep, innerRead) =>
      board.name === 'levhung'
        ? Effect.andThen(Effect.sleep('250000 millis'), () => innerRead(board, keep))
        : innerRead(board, keep),
  );

  const resHung = await Effect.runPromise(
    Effect.gen(function* () {
      yield* watchFor(Discovery.org, 'cw', 'LevWatch', 'https://jobs.lever.co/levwatch');
      yield* Discovery.prefer({ titleWords: ['software engineer'] });
      const hungTask = yield* forkTimed(vClock2, openBoard('https://jobs.lever.co/levhung'));
      yield* flushMacro();
      const catTask = yield* forkTimed(
        vClock2,
        Discovery.runOnce(ReadCatalog.readCatalog, 'cat-hung'),
      );
      const pullTask = yield* forkTimed(vClock2, runPull('pull-hung'));
      yield* driveVirtual(
        vClock2,
        () =>
          hungTask.doneAt() !== undefined &&
          catTask.doneAt() !== undefined &&
          pullTask.doneAt() !== undefined,
      );
      yield* Fiber.joinAll([hungTask.fiber, catTask.fiber, pullTask.fiber]);
      const afterTask = yield* forkTimed(vClock2, openBoard('https://jobs.lever.co/levafter'));
      yield* driveVirtual(vClock2, () => afterTask.doneAt() !== undefined);
      const after = yield* Fiber.join(afterTask.fiber);
      return {
        catDoneAt: catTask.doneAt(),
        pullDoneAt: pullTask.doneAt(),
        afterStatus: after.status,
      };
    }).pipe(Effect.provide(hungLayer.layer), Effect.provideService(Clock.Clock, vClock2.clock)),
  );

  expect(resHung.catDoneAt).toBe(119_000);
  expect(resHung.pullDoneAt).toBe(209_000);
  expect(boards2.reads.get('lever:levcat')).toBeUndefined();
  expect(boards2.reads.get('lever:levwatch')).toBeUndefined();
  expect(hungLayer.enqueued).toContainEqual({
    id: `jobs/catalog-more:${Discovery.org}:cat-hung`,
    name: Sources.readCatalogJob.name,
    organizationId: Discovery.org,
    at: 119_000,
  });
  expect(hungLayer.enqueued).toContainEqual({
    id: `jobs/pull-more:${Discovery.org}:cw:pull-hung`,
    name: BoardOpenings.pullBoardsJob.name,
    organizationId: Discovery.org,
    at: 209_000,
  });
  expect(resHung.afterStatus).toBe(200);
  expect(times2).toEqual([0, 251_000]);
  expect(hungLayer.peak()).toBe(1);
});
