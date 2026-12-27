import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import * as Catalog from '@repo/jobs/service/catalog';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import * as Clocks from '@repo/jobs/testing/clocks';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as EventLog2 from '@repo/sync/service/event-log';
import * as Jobs2 from '@repo/sync/service/jobs';
import { Clock, Duration, Effect, Fiber, Layer } from 'effect';

const { driveMono: driveVirtual, flushMacro, forkTimed, openBoard } = Clocks;

const posting = (id: string) => ({
  id,
  title: 'Senior Software Engineer',
  place: 'Remote',
  html: '<p>Build TypeScript backends.</p>',
});

const makeFrozenClocksVirtualTimers = (startMs = 0) =>
  Clocks.makeMonoWallClock(startMs, true, true);

function makeHandoffLayer(
  boards: ReturnType<typeof Jobs.fakeBoards>,
  vc: ReturnType<typeof makeFrozenClocksVirtualTimers>,
  delaysMs: ReadonlyMap<string, number>,
  catalogLines: ReadonlyArray<string> = [],
) {
  const enqueued: { id: string; name: string; at: number }[] = [];
  const layer = Layer.provideMerge(
    Layer.merge(
      Layer.effect(
        JobBoards2.JobBoards,
        JobBoards2.JobBoards.pipe(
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
        Jobs2.Outbox,
        Jobs2.Outbox.pipe(
          Effect.map((inner) => ({
            ...inner,
            enqueue: (db, job, payload, options) => {
              enqueued.push({ id: options.id, name: job.name, at: vc.monoMs() });
              return inner.enqueue(db, job, payload, options);
            },
          })),
        ),
      ),
    ),
    Layer.merge(
      Actor.ActorsTest(),
      Jobs.JobsTest(boards, undefined, {
        ...Jobs.noSources(),
        catalog: Catalog.catalogOf(catalogLines.join('\n')),
      }),
    ),
  );
  return { layer, enqueued };
}

test('pullBoards and readCatalog bound multi-org waits across successful gate handoffs when both clocks freeze', async () => {
  const pullBoardsFake = Jobs.fakeBoards();
  for (const name of ['levhold1', 'levhold2', 'levwatch-a', 'levwatch-b', 'levafter']) {
    pullBoardsFake.answer(
      `https://jobs.lever.co/${name}`,
      Fixtures.leverJson(name, [posting(name)]),
    );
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
      const log = yield* EventLog2.EventLog;
      for (const [orgId, id, slug] of [
        ['org-a', 'ca', 'levwatch-a'],
        ['org-b', 'cb', 'levwatch-b'],
      ] as const) {
        yield* log.commit(orgId, `watch:${orgId}`, (tx) =>
          addCompanyServer.run(
            { id, name: slug, boardUrl: `https://jobs.lever.co/${slug}`, at: Discovery.nextAt() },
            { db: tx, actor: { userId: `u-${orgId}`, organizationId: orgId } },
          ),
        );
      }
      const hold1Task = yield* forkTimed(vcPull, openBoard('https://jobs.lever.co/levhold1'));
      yield* flushMacro();
      const pullTask = yield* forkTimed(
        vcPull,
        PullBoards.pullBoards.execute(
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

  const catBoardsFake = Jobs.fakeBoards();
  for (const name of ['levhold1', 'levhold2', 'levcat', 'levafter']) {
    catBoardsFake.answer(
      `https://jobs.lever.co/${name}`,
      Fixtures.leverJson(name, [posting(name)]),
    );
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
      const log = yield* EventLog2.EventLog;
      for (const orgId of ['org-a', 'org-b'] as const) {
        yield* log.commit(orgId, `pref:${orgId}`, (tx) =>
          editPreferencesServer.run(
            { titleWords: ['software engineer'], at: Discovery.nextAt() },
            { db: tx, actor: { userId: `u-${orgId}`, organizationId: orgId } },
          ),
        );
      }
      const hold1Task = yield* forkTimed(vcCat, openBoard('https://jobs.lever.co/levhold1'));
      yield* flushMacro();
      const catTask = yield* forkTimed(
        vcCat,
        Discovery.runOnce(ReadCatalog.readCatalog, 'cat-handoff'),
      );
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
