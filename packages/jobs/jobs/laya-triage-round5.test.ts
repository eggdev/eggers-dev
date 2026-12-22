import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import type { Actor } from '@repo/identity/types/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Sources from '@repo/jobs/repo/sources';
import * as Catalog from '@repo/jobs/service/catalog';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import { DecisionModel } from '@repo/model/service/decision-model';
import type { DecisionState } from '@repo/model/service/decision-model';
import * as Decision from '@repo/model/testing/decision';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Clock, Duration, Effect, Layer } from 'effect';

let seq = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 14, 1, 0, seq++)).toISOString();
const orgActor = (id: string): Actor => ({ userId: `user-${id}`, organizationId: id });

const actAs = <R>(actor: Actor, change: ServerChange<R>, input: object) =>
  EventLog2.EventLog.pipe(
    Effect.flatMap((log) =>
      log.commit(actor.organizationId, `r5:${seq++}`, (tx) =>
        change.run({ at: nextAt(), ...input }, { db: tx, actor }),
      ),
    ),
  );

function seedOrgBank(actor: Actor) {
  return Effect.all([
    actAs(actor, addRoleServer, {
      id: 'r1',
      employer: 'Q',
      title: 'Software Engineer',
      start: '2021-01',
    }),
    actAs(actor, addProjectServer, { id: 'p1', roleId: 'r1', name: 'Core API' }),
    actAs(actor, addFactServer, { id: 'f1', projectId: 'p1', text: 'Built TypeScript APIs.' }),
  ]);
}

const pick = (choice: string, probabilities: Readonly<globalThis.Record<string, number>>) => ({
  job_family: {
    type: 'choice' as const,
    choice,
    probabilities,
    confidence: 0.9,
    answerConfidence: 0.9,
  },
});

function layaEvaluator(state: DecisionState) {
  if (typeof state === 'string') {
    return pick('other', { other: 0.9 });
  }
  const keyHit = 'target_titles' in state || 'roles' in state || 'headline' in state;
  return pick('software_engineering', {
    software_engineering: keyHit ? 0.95 : 0.91,
    data_ml_ai: 0.05,
  });
}

const liveClock = Effect.runSync(Clock.Clock);

function makeManualClock(startMs: number) {
  let nowMs = startMs;
  const ns = () => BigInt(nowMs) * 1_000_000n;
  const inc1s = Effect.sync(() => (nowMs += 1000));
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => nowMs,
    currentTimeMillis: Effect.sync(() => nowMs),
    currentTimeNanosUnsafe: ns,
    currentTimeNanos: Effect.sync(ns),
    monotonicTimeNanosUnsafe: ns,
    monotonicTimeNanos: Effect.sync(ns),
    sleep: (d) => (Duration.toMillis(d) === 1000 ? Effect.asVoid(inc1s) : liveClock.sleep(d)),
  };
  return {
    clock,
    nowMs: () => nowMs,
    advance: (ms: number) => (nowMs += ms),
    elapsedSec: () => Math.round((nowMs - startMs) / 1000),
  };
}

function slowDecisionLayer(clock: ReturnType<typeof makeManualClock>, stepMs: number) {
  let batchCalls = 0;
  const layer = Layer.effect(
    DecisionModel,
    DecisionModel.pipe(
      Effect.map((inner) => ({
        ...inner,
        decideBatch: (req) =>
          Effect.sync(() => {
            batchCalls += 1;
            clock.advance(stepMs);
          }).pipe(Effect.andThen(() => inner.decideBatch(req))),
      })),
    ),
  ).pipe(Layer.provide(Decision.fakeDecisionModel(layaEvaluator).layer));
  return { layer, calls: () => batchCalls };
}

function withTimedBoards<E, R>(
  baseLayer: Layer.Layer<R | JobBoards2.JobBoards, E>,
  clock: ReturnType<typeof makeManualClock>,
  readMs: number | (() => number),
  onRead?: (
    board: Parameters<JobBoards2.JobBoards['Service']['readBoard']>[0],
    nowMs: number,
  ) => void,
) {
  return Layer.provideMerge(
    Layer.effect(
      JobBoards2.JobBoards,
      JobBoards2.JobBoards.pipe(
        Effect.map((inner) => ({
          ...inner,
          readBoard: (board, filter) =>
            Effect.sync(() => {
              onRead?.(board, clock.nowMs());
              clock.advance(typeof readMs === 'number' ? readMs : readMs());
            }).pipe(Effect.andThen(() => inner.readBoard(board, filter))),
        })),
      ),
    ),
    baseLayer,
  );
}

function runClocked<A, E, R, LE>(
  layer: Layer.Layer<R, LE>,
  clock: ReturnType<typeof makeManualClock>,
  body: Effect.Effect<A, E, R>,
) {
  return Effect.runPromise(
    body.pipe(Effect.provide(layer), Effect.provideService(Clock.Clock, clock.clock)),
  );
}

function makeLeverCatalog(
  count: number,
  configure: (b: ReturnType<typeof Jobs2.fakeBoards>, url: string, i: number, slug: string) => void,
  extraLines: ReadonlyArray<string> = [],
) {
  const boards = Jobs2.fakeBoards();
  const lines = [...extraLines];
  for (let i = 0; i < count; i += 1) {
    const slug = `lev${String(i).padStart(2, '0')}`;
    lines.push(`lever\t${slug}\tLever Co ${i}`);
    configure(boards, `https://jobs.lever.co/${slug}`, i, slug);
  }
  return { boards, catalog: Catalog.catalogOf(lines.join('\n')) };
}

const swePostings = (count: number, offset: number) =>
  globalThis.Array.from({ length: count }, (_, idx) => ({
    id: String(offset + idx),
    title: `Software Engineer ${idx}`,
    place: 'Remote',
    html: '<p>Build TypeScript APIs in production.</p>',
  }));

function seedCatalogOrgs(actors: ReadonlyArray<Actor>) {
  return Effect.forEach(
    actors,
    (actor) =>
      seedOrgBank(actor).pipe(
        Effect.andThen(() => actAs(actor, editPreferencesServer, { titleWords: ['engineer'] })),
      ),
    { concurrency: 1 },
  );
}

const catClockStart = (hour: number) => makeManualClock(Date.UTC(2026, 11, 14, hour, 0, 0));
const catSources = (catalog: ReturnType<typeof Catalog.catalogOf>) => ({
  ...Jobs2.noSources(),
  catalog,
});

function runTimedLever<A, E>(
  setup: ReturnType<typeof makeLeverCatalog>,
  clock: ReturnType<typeof makeManualClock>,
  times: number[],
  body: Effect.Effect<A, E, Layer.Success<ReturnType<typeof Jobs2.JobsTest>>>,
  dec?: Layer.Layer<DecisionModel>,
) {
  const src = catSources(setup.catalog);
  const layer = withTimedBoards(
    Jobs2.JobsTest(setup.boards, undefined, src, dec),
    clock,
    0,
    (b, ts) => {
      if (b.provider === 'lever') {
        times.push(ts);
      }
    },
  );
  return runClocked(layer, clock, body);
}

const slowCat = Catalog.catalogOf('greenhouse\tslowboard\tSlowBoard');
const slowUrl = 'https://boards.greenhouse.io/slowboard';

function makeSlowCatalogCase(
  hour: number,
  orgIds: ReadonlyArray<string>,
  counts: ReadonlyArray<number>,
  jobId: string,
  initialReadMs: number,
  wakeReadMs?: number,
) {
  const boards = Jobs2.fakeBoards();
  let readIndex = 0;
  let currentReadMs = initialReadMs;
  const clock = catClockStart(hour);
  const decision = slowDecisionLayer(clock, 30_000);
  const layer = withTimedBoards(
    Jobs2.JobsTest(boards, undefined, catSources(slowCat), decision.layer),
    clock,
    () => currentReadMs,
    () => {
      const n = counts[readIndex++] ?? counts.at(-1) ?? 7;
      boards.answer(slowUrl, Fixtures.greenhouseJson('slowboard', swePostings(n, 40_000)));
    },
  );
  const orgs = orgIds.map(orgActor);
  const watchOrg = orgs.at(-1)?.organizationId ?? 'org-s1';
  return runClocked(
    layer,
    clock,
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* seedCatalogOrgs(orgs);
      yield* Discovery.runOnce(ReadCatalog.readCatalog, jobId);
      const midElapsed = clock.elapsedSec();
      const midJobs = (yield* Jobs.readJobs(db, watchOrg)).jobs.length;
      currentReadMs = wakeReadMs ?? currentReadMs;
      clock.advance(60_000);
      yield* JobRunnerServer.runDueJobs<JobServicesOf<[typeof ReadCatalog.readCatalog]>>([
        ReadCatalog.readCatalog,
      ]);
      return { midElapsed, midJobs, endJobs: (yield* Jobs.readJobs(db, watchOrg)).jobs.length };
    }),
  );
}

const gapsAtLeast1s = (times: ReadonlyArray<number>) =>
  times.slice(1).every((ts, i) => ts - (times[i] ?? 0) >= 1000);

const slowOrgs = ['org-s1', 'org-s2', 'org-s3', 'org-s4'];
const slowCounts = [15, 7, 7, 7];

test('slow catalog board reads reaching shared budget enqueue continuation and finish on wake', async () => {
  const multi = await makeSlowCatalogCase(1, slowOrgs, slowCounts, 'cat-slow-1', 7500);
  expect([multi.midJobs, multi.endJobs]).toEqual([0, 7]);
  expect(multi.midElapsed).toBeLessThanOrEqual(150);

  const zero = await makeSlowCatalogCase(2, ['org-s-zero'], [7], 'cat-slow-zero', 150_000, 1000);
  expect([zero.midJobs, zero.endJobs]).toEqual([0, 7]);
});

const noPullCommit = () => Effect.die(new Error('pullBoards commits via commitAsSystem.'));

test('50-board Lever catalog and 4-org 1s watched pulls stay inside 150s and 240s shared deadlines', async () => {
  const catSetup = makeLeverCatalog(50, (b, url, i, slug) => {
    b.answer(url, Fixtures.leverJson(slug, swePostings(15, 50_000 + i * 20)));
  });
  const catClock = catClockStart(3);
  const catDec = slowDecisionLayer(catClock, 30_000);
  const catTimes: number[] = [];
  const catElapsed = await runTimedLever(
    catSetup,
    catClock,
    catTimes,
    Effect.gen(function* () {
      yield* seedCatalogOrgs([orgActor('org-lever')]);
      yield* Discovery.runOnce(ReadCatalog.readCatalog, 'cat-lever-50');
      return catClock.elapsedSec();
    }),
    catDec.layer,
  );
  expect(catElapsed).toBeLessThanOrEqual(150);
  expect(catDec.calls()).toBe(5);
  expect(gapsAtLeast1s(catTimes)).toBe(true);

  const pullBoardsMock = Jobs2.fakeBoards();
  const pullUrl = 'https://job-boards.greenhouse.io/slowpull';
  pullBoardsMock.answer(pullUrl, Fixtures.greenhouseJson('slowpull', swePostings(23, 60_000)));
  const pullClock = catClockStart(4);
  const pullDec = slowDecisionLayer(pullClock, 30_000);
  const pullLayer = withTimedBoards(
    Jobs2.JobsTest(pullBoardsMock, undefined, Jobs2.noSources(), pullDec.layer),
    pullClock,
    1000,
  );
  const pullOut = await runClocked(
    pullLayer,
    pullClock,
    Effect.gen(function* () {
      for (const actor of ['org-p1', 'org-p2', 'org-p3', 'org-p4'].map(orgActor)) {
        yield* seedOrgBank(actor);
        yield* actAs(actor, addCompanyServer, { id: 'c1', name: 'SlowPull', boardUrl: pullUrl });
      }
      yield* PullBoards.pullBoards.execute(
        { companyId: '' },
        { jobId: 'pull-slow-multi', organizationId: null, attempt: 1, commit: noPullCommit },
      );
      return { calls: pullDec.calls(), elapsedSec: pullClock.elapsedSec() };
    }),
  );
  expect(pullOut.elapsedSec).toBeLessThanOrEqual(240);
  expect(pullOut.calls).toBe(7);
});

const catalogSnap = (
  db: Parameters<typeof Sources.findSource>[0],
  orgIds: ReadonlyArray<string>,
  nowMs: number,
) => Effect.all(orgIds.map((id) => Sources.findSource(db, id, 'catalog', new Date(nowMs))));

const cursors = (rows: ReadonlyArray<{ readonly cursor: string }>) => rows.map((s) => s.cursor);

async function assertEdgeProbe(
  setup: ReturnType<typeof makeLeverCatalog>,
  hour: number,
  jobId: string,
  orgIds: ReadonlyArray<string>,
  want: readonly [string[], string[], number[], number],
) {
  const clock = catClockStart(hour);
  const dec = slowDecisionLayer(clock, 29_250);
  const times: number[] = [];
  const got = await runTimedLever(
    setup,
    clock,
    times,
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* seedCatalogOrgs(orgIds.map(orgActor));
      yield* Discovery.runOnce(ReadCatalog.readCatalog, jobId);
      const mid = yield* catalogSnap(db, orgIds, clock.nowMs());
      const [midSec, midCount] = [clock.elapsedSec(), times.length];
      clock.advance(60_000);
      let due = 1;
      while (due > 0) {
        due = yield* JobRunnerServer.runDueJobs<JobServicesOf<[typeof ReadCatalog.readCatalog]>>(
          [ReadCatalog.readCatalog],
          1,
        );
      }
      const end = yield* catalogSnap(db, orgIds, clock.nowMs());
      return [midSec, midCount, cursors(mid), cursors(end), end.map((s) => s.progress)] as const;
    }),
    dec.layer,
  );
  expect([...got, times.length]).toEqual([120, 8, ...want]);
  expect(gapsAtLeast1s(times)).toBe(true);
}

test('Lever catalog enforces 1s cadence across failures, 29.25s batch budget edge, and wake claims', async () => {
  const failClock = catClockStart(5);
  const failTimes: number[] = [];
  const failOut = await runTimedLever(
    makeLeverCatalog(50, (b, url) => b.fail(url, 'no-answer')),
    failClock,
    failTimes,
    Effect.gen(function* () {
      yield* seedCatalogOrgs([orgActor('org-lfail')]);
      yield* Discovery.runOnce(ReadCatalog.readCatalog, 'cat-lever-fail');
      const [src] = yield* catalogSnap(yield* Database2.Database, ['org-lfail'], failClock.nowMs());
      return { elapsed: failClock.elapsedSec(), cursor: src?.cursor, problem: src?.problem };
    }),
  );
  expect(failTimes).toHaveLength(50);
  expect(gapsAtLeast1s(failTimes)).toBe(true);
  expect(failOut).toEqual({ elapsed: 49, cursor: ReadCatalog.doneCursor, problem: 'no-answer' });

  const setup4 = (n: number, off: number, extra: ReadonlyArray<string> = []) =>
    makeLeverCatalog(
      n,
      (b, u, i, s) => b.answer(u, Fixtures.leverJson(s, i < 4 ? swePostings(7, off + i * 20) : [])),
      extra,
    );
  await assertEdgeProbe(
    setup4(50, 70_000),
    6,
    'cat-lever-edge',
    ['org-l1', 'org-l2'],
    [['lever:lev07', ''], [ReadCatalog.doneCursor, 'lever:lev06'], [50, 7], 57],
  );
  const mixed = setup4(48, 80_000, ['ashby\tash0\tAshby 0', 'greenhouse\tgh0\tGreenhouse 0']);
  mixed.boards.answer('https://jobs.ashbyhq.com/ash0', Fixtures.ashbyJson('ash0', []));
  mixed.boards.answer('https://boards.greenhouse.io/gh0', Fixtures.greenhouseJson('gh0', []));
  await assertEdgeProbe(
    mixed,
    7,
    'cat-mixed-edge',
    ['org-m1', 'org-m2'],
    [['lever:lev07', 'greenhouse:gh0'], [ReadCatalog.doneCursor, 'lever:lev06'], [50, 9], 55],
  );
});
