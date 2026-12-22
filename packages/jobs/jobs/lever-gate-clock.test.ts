import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as RoutesServer from '@repo/jobs/runtime/routes.server';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as EventLog2 from '@repo/sync/service/event-log';
import * as Jobs2 from '@repo/sync/service/jobs';
import { Clock, Deferred, Duration, Effect, Fiber, Layer } from 'effect';
import { HttpServerRequest } from 'effect/http';

const liveClock = Effect.runSync(Clock.Clock);

const posting = (id: string) => ({
  id,
  title: 'Senior Software Engineer',
  place: 'Remote',
  html: '<p>Build TypeScript backends.</p>',
});

function makeMonoWallClock(startMs: number, freezeWall = false, freezeMono = false) {
  let monoMs = startMs;
  let wallMs = startMs;
  const timers: { at: number; wake: () => void; cancelled: boolean }[] = [];
  const wallNs = () => BigInt(wallMs) * 1_000_000n;
  const monoNs = () => BigInt(freezeMono ? startMs : monoMs) * 1_000_000n;
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => wallMs,
    currentTimeMillis: Effect.sync(() => wallMs),
    currentTimeNanosUnsafe: wallNs,
    currentTimeNanos: Effect.sync(wallNs),
    monotonicTimeNanosUnsafe: monoNs,
    monotonicTimeNanos: Effect.sync(monoNs),
    sleep: (d) => {
      const ms = Duration.toMillis(d);
      if (ms === 30_000) {
        return liveClock.sleep(d);
      }
      if (ms <= 0) {
        return Effect.void;
      }
      return Effect.callback<null>((resume) => {
        const entry = {
          at: monoMs + ms,
          wake: () => resume(Effect.succeed(null)),
          cancelled: false,
        };
        timers.push(entry);
        return Effect.sync(() => {
          entry.cancelled = true;
        });
      }).pipe(Effect.asVoid);
    },
  };
  const stepNext = () => {
    const active = timers.filter((t) => !t.cancelled).toSorted((a, b) => a.at - b.at);
    if (active.length === 0) {
      return false;
    }
    const nextMono = Math.max(monoMs, active[0]?.at ?? monoMs);
    if (!freezeWall) {
      wallMs += nextMono - monoMs;
    }
    monoMs = nextMono;
    for (const timer of timers.splice(0)) {
      if (!timer.cancelled && timer.at <= monoMs) {
        timer.cancelled = true;
        timer.wake();
      } else if (!timer.cancelled) {
        timers.push(timer);
      }
    }
    return true;
  };
  return {
    clock,
    monoMs: () => monoMs,
    wallMs: () => wallMs,
    shiftWall: (ms: number) => (wallMs += ms),
    stepNext,
  };
}

const flushMacro = () =>
  Effect.promise(
    () =>
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), 0);
      }),
  );

function driveMono<E = never, R = never>(
  mw: ReturnType<typeof makeMonoWallClock>,
  isDone: () => boolean,
  onTick?: () => Effect.Effect<void, E, R>,
) {
  return Effect.gen(function* () {
    while (!isDone()) {
      yield* flushMacro();
      if (onTick) {
        yield* onTick();
      }
      if (isDone() || !mw.stepNext()) {
        break;
      }
    }
  });
}

function forkTimed<A, E, R>(
  mw: ReturnType<typeof makeMonoWallClock>,
  effect: Effect.Effect<A, E, R>,
) {
  let doneAt: number | undefined;
  return Effect.forkChild(
    effect.pipe(
      Effect.ensuring(
        Effect.sync(() => {
          doneAt = mw.monoMs();
        }),
      ),
    ),
  ).pipe(Effect.map((fiber) => ({ fiber, doneAt: () => doneAt })));
}

const openBoard = (url: string) => {
  const req = new Request(`http://api.test/openings?url=${encodeURIComponent(url)}`);
  return RoutesServer.readBoardOpeningsRoute.handle(HttpServerRequest.fromWeb(req));
};

const runPull = (jobId: string) =>
  PullBoards.pullBoards.execute(
    { companyId: '' },
    {
      jobId,
      organizationId: null,
      attempt: 1,
      commit: () => Effect.die(new Error('pullBoards commits through commitAsSystem.')),
    },
  );

function withOutboxSpy<E, R>(baseLayer: Layer.Layer<R | Jobs2.Outbox, E>, nowMs: () => number) {
  const enqueued: { id: string; name: string; organizationId: string | null; at: number }[] = [];
  const spy = Layer.effect(
    Jobs2.Outbox,
    Jobs2.Outbox.pipe(
      Effect.map((inner) => ({
        ...inner,
        enqueue: (db, job, payload, options) => {
          enqueued.push({
            id: options.id,
            name: job.name,
            organizationId: options.organizationId,
            at: nowMs(),
          });
          return inner.enqueue(db, job, payload, options);
        },
      })),
    ),
  );
  return { layer: Layer.provideMerge(spy, baseLayer), enqueued };
}

test('pullBoards expires queued Lever wait when wall clock moves back -25 ms at 208.990 s', async () => {
  const boards = Jobs.fakeBoards();
  boards.answer('https://boards.greenhouse.io/ghslow', Fixtures.greenhouseJson('ghslow', []));
  boards.answer('https://jobs.lever.co/levhold', Fixtures.leverJson('levhold', [posting('h1')]));
  boards.answer('https://jobs.lever.co/levwatch', Fixtures.leverJson('levwatch', [posting('w1')]));
  const mw = makeMonoWallClock(0);
  const ready = Deferred.makeUnsafe<null>();
  let holdDone = false;
  const spied = withOutboxSpy(
    Layer.provideMerge(
      Layer.effect(
        JobBoards2.JobBoards,
        JobBoards2.JobBoards.pipe(
          Effect.map((inner) => ({
            ...inner,
            readBoard: (board, keep) => {
              if (board.name === 'ghslow') {
                return Effect.sleep('208990 millis').pipe(
                  Effect.andThen(Effect.sync(() => (holdDone = true))),
                  Effect.andThen(Deferred.await(ready)),
                  Effect.andThen(() => inner.readBoard(board, keep)),
                );
              }
              if (board.name === 'levhold') {
                return Effect.andThen(Effect.sleep('55000 millis'), () =>
                  inner.readBoard(board, keep),
                );
              }
              return inner.readBoard(board, keep);
            },
          })),
        ),
      ),
      Layer.merge(Actor.ActorsTest(), Jobs.JobsTest(boards)),
    ),
    mw.monoMs,
  );
  const res = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* EventLog2.EventLog;
      yield* log.commit('org-a', 'watch:org-a:ca', (tx) =>
        addCompanyServer.run(
          {
            id: 'ca',
            name: 'GhSlow',
            boardUrl: 'https://boards.greenhouse.io/ghslow',
            at: Discovery.nextAt(),
          },
          { db: tx, actor: { userId: 'u1', organizationId: 'org-a' } },
        ),
      );
      yield* log.commit('org-b', 'watch:org-b:cb', (tx) =>
        addCompanyServer.run(
          {
            id: 'cb',
            name: 'LevWatch',
            boardUrl: 'https://jobs.lever.co/levwatch',
            at: Discovery.nextAt(),
          },
          { db: tx, actor: { userId: 'u2', organizationId: 'org-b' } },
        ),
      );
      const pullTask = yield* forkTimed(mw, runPull('pull-back-25'));
      let holdTask: ReturnType<typeof forkTimed> extends Effect.Effect<infer T, unknown, unknown>
        ? T | undefined
        : never;
      yield* driveMono(
        mw,
        () => pullTask.doneAt() !== undefined && holdTask?.doneAt() !== undefined,
        () =>
          Effect.gen(function* () {
            if (holdDone && !holdTask) {
              holdTask = yield* forkTimed(
                mw,
                openBoard('https://jobs.lever.co/levhold').pipe(Effect.asVoid),
              );
              yield* flushMacro();
              yield* Deferred.succeed(ready, null);
              yield* Effect.forkChild(
                Effect.sleep('5 millis').pipe(Effect.andThen(Effect.sync(() => mw.shiftWall(-25)))),
              );
            }
          }),
      );
      yield* Fiber.join(pullTask.fiber);
      if (holdTask) {
        yield* Fiber.join(holdTask.fiber);
      }
      return { pullDoneAt: pullTask.doneAt(), holdDoneAt: holdTask?.doneAt() };
    }).pipe(Effect.provide(spied.layer), Effect.provideService(Clock.Clock, mw.clock)),
  );
  expect(res.pullDoneAt).toBe(209_000);
  expect(res.holdDoneAt).toBe(263_990);
  expect(boards.reads.get('lever:levwatch')).toBeUndefined();
  expect(
    spied.enqueued.some((e) => e.id === 'jobs/pull-more:org-b:cb:pull-back-25' && e.at === 209_000),
  ).toBe(true);
});

async function runHungWallCase(
  jobId: string,
  freezeWall: boolean,
  freezeMono = false,
  shiftAtMs?: number,
  shiftMs = 0,
) {
  const boards = Jobs.fakeBoards();
  boards.answer('https://jobs.lever.co/levhung', Fixtures.leverJson('levhung', [posting('h1')]));
  boards.answer(
    'https://jobs.lever.co/levwatch-a',
    Fixtures.leverJson('levwatch-a', [posting('wa')]),
  );
  boards.answer(
    'https://jobs.lever.co/levwatch-b',
    Fixtures.leverJson('levwatch-b', [posting('wb')]),
  );
  const mw = makeMonoWallClock(0, freezeWall, freezeMono);
  const spied = withOutboxSpy(
    Layer.provideMerge(
      Layer.effect(
        JobBoards2.JobBoards,
        JobBoards2.JobBoards.pipe(
          Effect.map((inner) => ({
            ...inner,
            readBoard: (board, keep) =>
              board.name === 'levhung'
                ? Effect.andThen(Effect.sleep('250000 millis'), () => inner.readBoard(board, keep))
                : inner.readBoard(board, keep),
          })),
        ),
      ),
      Layer.merge(Actor.ActorsTest(), Jobs.JobsTest(boards)),
    ),
    mw.monoMs,
  );
  const out = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* EventLog2.EventLog;
      yield* log.commit('org-a', `watch:org-a:${jobId}`, (tx) =>
        addCompanyServer.run(
          {
            id: 'ca',
            name: 'LevWatchA',
            boardUrl: 'https://jobs.lever.co/levwatch-a',
            at: Discovery.nextAt(),
          },
          { db: tx, actor: { userId: 'u1', organizationId: 'org-a' } },
        ),
      );
      yield* log.commit('org-b', `watch:org-b:${jobId}`, (tx) =>
        addCompanyServer.run(
          {
            id: 'cb',
            name: 'LevWatchB',
            boardUrl: 'https://jobs.lever.co/levwatch-b',
            at: Discovery.nextAt(),
          },
          { db: tx, actor: { userId: 'u2', organizationId: 'org-b' } },
        ),
      );
      const holdTask = yield* forkTimed(mw, openBoard('https://jobs.lever.co/levhung'));
      yield* flushMacro();
      const pullTask = yield* forkTimed(mw, runPull(jobId));
      if (shiftAtMs !== undefined) {
        yield* Effect.forkChild(
          Effect.sleep(Duration.millis(shiftAtMs)).pipe(
            Effect.andThen(Effect.sync(() => mw.shiftWall(shiftMs))),
          ),
        );
      }
      yield* driveMono(
        mw,
        () => holdTask.doneAt() !== undefined && pullTask.doneAt() !== undefined,
      );
      yield* Fiber.joinAll([holdTask.fiber, pullTask.fiber]);
      return { pullDoneAt: pullTask.doneAt(), holdDoneAt: holdTask.doneAt() };
    }).pipe(Effect.provide(spied.layer), Effect.provideService(Clock.Clock, mw.clock)),
  );
  return {
    ...out,
    watchedReads:
      (boards.reads.get('lever:levwatch-a') ?? 0) + (boards.reads.get('lever:levwatch-b') ?? 0),
    enqueued: spied.enqueued,
  };
}

test('pullBoards carries elapsed budget across orgs under -50s slew, frozen wall, and frozen wall+mono clocks', async () => {
  const cases = [
    await runHungWallCase('pull-back-50s', false, false, 100_000, -50_000),
    await runHungWallCase('pull-frozen-wall', true, false),
    await runHungWallCase('pull-frozen-both', true, true),
  ] as const;
  const ids = ['pull-back-50s', 'pull-frozen-wall', 'pull-frozen-both'] as const;
  for (const [i, res] of cases.entries()) {
    const jobId = ids[i];
    expect(res.pullDoneAt).toBe(209_000);
    expect(res.holdDoneAt).toBe(250_000);
    expect(res.watchedReads).toBe(0);
    expect(
      res.enqueued.some((e) => e.id === `jobs/pull-more:org-a:ca:${jobId}` && e.at === 209_000),
    ).toBe(true);
    expect(
      res.enqueued.some((e) => e.id === `jobs/pull-more:org-b:cb:${jobId}` && e.at === 209_000),
    ).toBe(true);
  }
});
