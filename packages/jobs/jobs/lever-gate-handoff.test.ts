import { expect, test } from 'bun:test';

import { ActorsTest } from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { readCatalog } from '@repo/jobs/jobs/read-catalog';
import { readBoardOpeningsRoute } from '@repo/jobs/runtime/routes.server';
import { catalogOf } from '@repo/jobs/service/catalog';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { nextAt, runOnce } from '@repo/jobs/testing/discovery';
import { leverJson } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards, noSources } from '@repo/jobs/testing/jobs';
import { EventLog } from '@repo/sync/service/event-log';
import { Outbox } from '@repo/sync/service/jobs';
import { Clock, Duration, Effect, Fiber, Layer } from 'effect';
import { HttpServerRequest } from 'effect/http';

const liveClock = Effect.runSync(Clock.Clock);

const posting = (id: string) => ({
  id,
  title: 'Senior Software Engineer',
  place: 'Remote',
  html: '<p>Build TypeScript backends.</p>',
});

function makeFrozenClocksVirtualTimers(startMs = 0) {
  let virtualMs = startMs;
  const timers: Array<{ at: number; wake: () => void; cancelled: boolean }> = [];
  const frozenNs = () => BigInt(startMs) * 1_000_000n;
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => startMs,
    currentTimeMillis: Effect.sync(() => startMs),
    currentTimeNanosUnsafe: frozenNs,
    currentTimeNanos: Effect.sync(frozenNs),
    monotonicTimeNanosUnsafe: frozenNs,
    monotonicTimeNanos: Effect.sync(frozenNs),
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
          at: virtualMs + ms,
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
    virtualMs = Math.max(virtualMs, active[0]?.at ?? virtualMs);
    for (const timer of timers.splice(0)) {
      if (!timer.cancelled && timer.at <= virtualMs) {
        timer.cancelled = true;
        timer.wake();
      } else if (!timer.cancelled) {
        timers.push(timer);
      }
    }
    return true;
  };
  return { clock, virtualMs: () => virtualMs, stepNext };
}

const flushMacro = () =>
  Effect.promise(
    () =>
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), 0);
      }),
  );

function driveVirtual(vc: ReturnType<typeof makeFrozenClocksVirtualTimers>, isDone: () => boolean) {
  return Effect.gen(function* () {
    while (!isDone()) {
      yield* flushMacro();
      if (isDone() || !vc.stepNext()) {
        break;
      }
    }
  });
}

function forkTimed<A, E, R>(
  vc: ReturnType<typeof makeFrozenClocksVirtualTimers>,
  effect: Effect.Effect<A, E, R>,
) {
  let doneAt: number | undefined;
  return Effect.forkChild(
    effect.pipe(
      Effect.ensuring(
        Effect.sync(() => {
          doneAt = vc.virtualMs();
        }),
      ),
    ),
  ).pipe(Effect.map((fiber) => ({ fiber, doneAt: () => doneAt })));
}

const openBoard = (url: string) => {
  const req = new Request(`http://api.test/openings?url=${encodeURIComponent(url)}`);
  return readBoardOpeningsRoute.handle(HttpServerRequest.fromWeb(req));
};

function makeHandoffLayer(
  boards: ReturnType<typeof fakeBoards>,
  vc: ReturnType<typeof makeFrozenClocksVirtualTimers>,
  delaysMs: ReadonlyMap<string, number>,
  catalogLines: ReadonlyArray<string> = [],
) {
  const enqueued: Array<{ id: string; name: string; at: number }> = [];
  const layer = Layer.provideMerge(
    Layer.merge(
      Layer.effect(
        JobBoards,
        JobBoards.pipe(
          Effect.map((inner) => ({
            ...inner,
            readBoard: (board, keep) => {
              const ms = delaysMs.get(board.name) ?? 0;
              return ms > 0
                ? Effect.andThen(Effect.sleep(Duration.millis(ms)), () =>
                    inner.readBoard(board, keep),
                  )
                : inner.readBoard(board, keep);
            },
          })),
        ),
      ),
      Layer.effect(
        Outbox,
        Outbox.pipe(
          Effect.map((inner) => ({
            ...inner,
            enqueue: (db, job, payload, options) => {
              enqueued.push({ id: options.id, name: job.name, at: vc.virtualMs() });
              return inner.enqueue(db, job, payload, options);
            },
          })),
        ),
      ),
    ),
    Layer.merge(
      ActorsTest(),
      JobsTest(boards, undefined, { ...noSources(), catalog: catalogOf(catalogLines.join('\n')) }),
    ),
  );
  return { layer, enqueued };
}

test('pullBoards and readCatalog bound multi-org waits across successful gate handoffs when both clocks freeze', async () => {
  const pullBoardsFake = fakeBoards();
  for (const name of ['levhold1', 'levhold2', 'levwatch-a', 'levwatch-b', 'levafter']) {
    pullBoardsFake.answer(`https://jobs.lever.co/${name}`, leverJson(name, [posting(name)]));
  }
  const vcPull = makeFrozenClocksVirtualTimers(0);
  const pullHarness = makeHandoffLayer(
    pullBoardsFake,
    vcPull,
    new Map([
      ['levhold1', 200_000],
      ['levhold2', 100_000],
    ]),
  );

  const pullRes = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* EventLog;
      for (const [orgId, id, slug] of [
        ['org-a', 'ca', 'levwatch-a'],
        ['org-b', 'cb', 'levwatch-b'],
      ] as const) {
        yield* log.commit(orgId, `watch:${orgId}`, (tx) =>
          addCompanyServer.run(
            { id, name: slug, boardUrl: `https://jobs.lever.co/${slug}`, at: nextAt() },
            { db: tx, actor: { userId: `u-${orgId}`, organizationId: orgId } },
          ),
        );
      }
      const hold1Task = yield* forkTimed(vcPull, openBoard('https://jobs.lever.co/levhold1'));
      yield* flushMacro();
      const pullTask = yield* forkTimed(
        vcPull,
        pullBoards.execute(
          { companyId: '' },
          {
            jobId: 'pull-handoff',
            organizationId: null,
            attempt: 1,
            commit: () => Effect.die(new Error('pullBoards commits through commitAsSystem.')),
          },
        ),
      );
      yield* flushMacro();
      const hold2Task = yield* forkTimed(vcPull, openBoard('https://jobs.lever.co/levhold2'));
      yield* driveVirtual(
        vcPull,
        () =>
          hold1Task.doneAt() !== undefined &&
          pullTask.doneAt() !== undefined &&
          hold2Task.doneAt() !== undefined,
      );
      yield* Fiber.joinAll([hold1Task.fiber, pullTask.fiber, hold2Task.fiber]);
      const afterTask = yield* forkTimed(vcPull, openBoard('https://jobs.lever.co/levafter'));
      yield* driveVirtual(vcPull, () => afterTask.doneAt() !== undefined);
      const after = yield* Fiber.join(afterTask.fiber);
      return {
        pullDoneAt: pullTask.doneAt(),
        hold2DoneAt: hold2Task.doneAt(),
        afterStatus: after.status,
      };
    }).pipe(Effect.provide(pullHarness.layer), Effect.provideService(Clock.Clock, vcPull.clock)),
  );

  expect(pullRes.pullDoneAt).toBe(209_000);
  expect(pullRes.hold2DoneAt).toBe(302_000);
  expect(pullRes.afterStatus).toBe(200);
  expect(pullBoardsFake.reads.get('lever:levwatch-a')).toBe(1);
  expect(pullBoardsFake.reads.get('lever:levwatch-b')).toBeUndefined();
  expect(
    pullHarness.enqueued.some(
      (e) => e.id === 'jobs/pull-more:org-b:cb:pull-handoff' && e.at === 209_000,
    ),
  ).toBe(true);

  const catBoardsFake = fakeBoards();
  for (const name of ['levhold1', 'levhold2', 'levcat', 'levafter']) {
    catBoardsFake.answer(`https://jobs.lever.co/${name}`, leverJson(name, [posting(name)]));
  }
  const vcCat = makeFrozenClocksVirtualTimers(0);
  const catHarness = makeHandoffLayer(
    catBoardsFake,
    vcCat,
    new Map([
      ['levhold1', 110_000],
      ['levhold2', 100_000],
    ]),
    ['lever\tlevcat\tLevCat'],
  );

  const catRes = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* EventLog;
      for (const orgId of ['org-a', 'org-b'] as const) {
        yield* log.commit(orgId, `pref:${orgId}`, (tx) =>
          editPreferencesServer.run(
            { titleWords: ['software engineer'], at: nextAt() },
            { db: tx, actor: { userId: `u-${orgId}`, organizationId: orgId } },
          ),
        );
      }
      const hold1Task = yield* forkTimed(vcCat, openBoard('https://jobs.lever.co/levhold1'));
      yield* flushMacro();
      const catTask = yield* forkTimed(vcCat, runOnce(readCatalog, 'cat-handoff'));
      yield* flushMacro();
      const hold2Task = yield* forkTimed(vcCat, openBoard('https://jobs.lever.co/levhold2'));
      yield* driveVirtual(
        vcCat,
        () =>
          hold1Task.doneAt() !== undefined &&
          catTask.doneAt() !== undefined &&
          hold2Task.doneAt() !== undefined,
      );
      yield* Fiber.joinAll([hold1Task.fiber, catTask.fiber, hold2Task.fiber]);
      const afterTask = yield* forkTimed(vcCat, openBoard('https://jobs.lever.co/levafter'));
      yield* driveVirtual(vcCat, () => afterTask.doneAt() !== undefined);
      const after = yield* Fiber.join(afterTask.fiber);
      return {
        catDoneAt: catTask.doneAt(),
        hold2DoneAt: hold2Task.doneAt(),
        afterStatus: after.status,
      };
    }).pipe(Effect.provide(catHarness.layer), Effect.provideService(Clock.Clock, vcCat.clock)),
  );

  expect(catRes.catDoneAt).toBe(119_000);
  expect(catRes.hold2DoneAt).toBe(212_000);
  expect(catRes.afterStatus).toBe(200);
  expect(catBoardsFake.reads.get('lever:levcat')).toBe(1);
  expect(
    catHarness.enqueued.some(
      (e) => e.id === 'jobs/catalog-more:org-b:cat-handoff' && e.at === 119_000,
    ),
  ).toBe(true);
});
