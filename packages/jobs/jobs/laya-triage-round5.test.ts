import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import type { Actor } from '@repo/identity/types/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { doneCursor, readCatalog } from '@repo/jobs/jobs/read-catalog';
import { readJobs } from '@repo/jobs/repo/jobs';
import { findSource } from '@repo/jobs/repo/sources';
import { catalogOf } from '@repo/jobs/service/catalog';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { runOnce } from '@repo/jobs/testing/discovery';
import { greenhouseJson, leverJson } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards, noSources } from '@repo/jobs/testing/jobs';
import { DecisionModel } from '@repo/model/service/decision-model';
import type { DecisionState } from '@repo/model/service/decision-model';
import { fakeDecisionModel } from '@repo/model/testing/decision';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Clock, Duration, Effect, Layer } from 'effect';

let seq = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 14, 1, 0, seq++)).toISOString();
const orgActor = (id: string): Actor => ({ userId: `user-${id}`, organizationId: id });

function actAs<R>(actor: Actor, change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    return yield* log.commit(actor.organizationId, `r5:${seq++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor }),
    );
  });
}

const seedOrgBank = (actor: Actor) =>
  Effect.gen(function* () {
    yield* actAs(actor, addRoleServer, {
      id: 'r1',
      employer: 'Q',
      title: 'Software Engineer',
      start: '2021-01',
    });
    yield* actAs(actor, addProjectServer, { id: 'p1', roleId: 'r1', name: 'Core API' });
    yield* actAs(actor, addFactServer, {
      id: 'f1',
      projectId: 'p1',
      text: 'Built TypeScript APIs.',
    });
  });

function layaEvaluator(state: DecisionState) {
  let choice = 'software_engineering';
  let probabilities: Readonly<Record<string, number>> = {
    software_engineering: 0.91,
    data_ml_ai: 0.05,
  };
  if (typeof state === 'string') {
    choice = 'other';
    probabilities = { other: 0.9 };
  } else if ('target_titles' in state || 'roles' in state || 'headline' in state) {
    probabilities = { software_engineering: 0.95, data_ml_ai: 0.05 };
  }
  return {
    job_family: {
      type: 'choice' as const,
      choice,
      probabilities,
      confidence: 0.9,
      answerConfidence: 0.9,
    },
  };
}

const liveClock = Effect.runSync(Clock.Clock);

function makeManualClock(startMs: number) {
  let nowMs = startMs;
  const ns = () => BigInt(nowMs) * 1_000_000n;
  const inc1s = Effect.sync(() => {
    nowMs += 1000;
  });
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => nowMs,
    currentTimeMillis: Effect.sync(() => nowMs),
    currentTimeNanosUnsafe: ns,
    currentTimeNanos: Effect.sync(ns),
    monotonicTimeNanosUnsafe: ns,
    monotonicTimeNanos: Effect.sync(ns),
    sleep: (d) => (Duration.toMillis(d) === 1000 ? inc1s : liveClock.sleep(d)),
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
  const base = fakeDecisionModel(layaEvaluator);
  const layer = Layer.effect(
    DecisionModel,
    Effect.gen(function* () {
      const inner = yield* DecisionModel;
      return {
        ...inner,
        decideBatch: (request) =>
          Effect.gen(function* () {
            batchCalls += 1;
            clock.advance(stepMs);
            return yield* inner.decideBatch(request);
          }),
      };
    }),
  ).pipe(Layer.provide(base.layer));
  return { layer, calls: () => batchCalls };
}

function withTimedBoards<E, R>(
  baseLayer: Layer.Layer<R | JobBoards, E>,
  clock: ReturnType<typeof makeManualClock>,
  readMs: number | (() => number),
  onRead?: (board: Parameters<JobBoards['Service']['readBoard']>[0], nowMs: number) => void,
) {
  return Layer.provideMerge(
    Layer.effect(
      JobBoards,
      Effect.gen(function* () {
        const inner = yield* JobBoards;
        return {
          ...inner,
          readBoard: (board, filter) =>
            Effect.gen(function* () {
              onRead?.(board, clock.nowMs());
              clock.advance(typeof readMs === 'number' ? readMs : readMs());
              return yield* inner.readBoard(board, filter);
            }),
        };
      }),
    ),
    baseLayer,
  );
}

function makeLeverCatalog(
  count: number,
  configure: (b: ReturnType<typeof fakeBoards>, url: string, i: number, slug: string) => void,
) {
  const boards = fakeBoards();
  const lines: Array<string> = [];
  for (let i = 0; i < count; i += 1) {
    const slug = `lev${String(i).padStart(2, '0')}`;
    lines.push(`lever\t${slug}\tLever Co ${i}`);
    configure(boards, `https://jobs.lever.co/${slug}`, i, slug);
  }
  return { boards, catalog: catalogOf(lines.join('\n')) };
}

function swePostings(count: number, offset: number) {
  return Array.from({ length: count }, (_, idx) => ({
    id: String(offset + idx),
    title: `Software Engineer ${idx}`,
    place: 'Remote',
    html: '<p>Build TypeScript APIs in production.</p>',
  }));
}

const pullCommitError = () => Effect.die(new Error('pullBoards commits via commitAsSystem.'));

function runPullJob(organizationId: string | null, jobId: string) {
  return pullBoards.execute(
    { companyId: '' },
    { jobId, organizationId, attempt: 1, commit: pullCommitError },
  );
}

function seedCatalogOrgs(actors: ReadonlyArray<Actor>) {
  return Effect.gen(function* () {
    for (const actor of actors) {
      yield* seedOrgBank(actor);
      yield* actAs(actor, editPreferencesServer, { titleWords: ['engineer'] });
    }
  });
}

const catClockStart = (hour: number) => makeManualClock(Date.UTC(2026, 11, 14, hour, 0, 0));

const catSources = (catalog: ReturnType<typeof catalogOf>) => ({ ...noSources(), catalog });

function runTimedLever<A, E>(
  setup: ReturnType<typeof makeLeverCatalog>,
  clock: ReturnType<typeof makeManualClock>,
  times: Array<number>,
  body: Effect.Effect<A, E, Layer.Success<ReturnType<typeof JobsTest>>>,
  dec?: Layer.Layer<DecisionModel>,
) {
  const layer = withTimedBoards(
    JobsTest(setup.boards, undefined, catSources(setup.catalog), dec),
    clock,
    0,
    (_b, ts) => times.push(ts),
  );
  return Effect.runPromise(
    body.pipe(Effect.provide(layer), Effect.provideService(Clock.Clock, clock.clock)),
  );
}

function makeSlowCatalogCase(opts: {
  readonly hour: number;
  readonly orgIds: ReadonlyArray<string>;
  readonly counts: ReadonlyArray<number>;
  readonly jobId: string;
  readonly initialReadMs: number;
  readonly wakeReadMs?: number;
}) {
  const boards = fakeBoards();
  let readIndex = 0;
  const boardUrl = 'https://boards.greenhouse.io/slowboard';
  const refreshAnswer = () => {
    const n = opts.counts[readIndex] ?? opts.counts.at(-1) ?? 7;
    readIndex += 1;
    boards.answer(boardUrl, greenhouseJson('slowboard', swePostings(n, 40_000)));
  };
  let currentReadMs = opts.initialReadMs;
  const clock = catClockStart(opts.hour);
  const decision = slowDecisionLayer(clock, 30_000);
  const slowCat = catalogOf('greenhouse\tslowboard\tSlowBoard');
  const layer = withTimedBoards(
    JobsTest(boards, undefined, catSources(slowCat), decision.layer),
    clock,
    () => currentReadMs,
    refreshAnswer,
  );
  const orgs = opts.orgIds.map(orgActor);
  const watchOrg = orgs.at(-1)?.organizationId ?? 'org-s1';
  return Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      yield* seedCatalogOrgs(orgs);
      yield* runOnce(readCatalog, opts.jobId);
      const midElapsed = clock.elapsedSec();
      const midJobs = (yield* readJobs(db, watchOrg)).jobs.length;
      currentReadMs = opts.wakeReadMs ?? currentReadMs;
      clock.advance(60_000);
      yield* runDueJobs<JobServicesOf<[typeof readCatalog]>>([readCatalog]);
      const endJobs = (yield* readJobs(db, watchOrg)).jobs.length;
      return { midElapsed, midJobs, endJobs };
    }).pipe(Effect.provide(layer), Effect.provideService(Clock.Clock, clock.clock)),
  );
}

const zeroCounts: ReadonlyArray<number> = [7];

test('slow catalog board reads reaching shared budget enqueue continuation and finish on wake', async () => {
  const multi = await makeSlowCatalogCase({
    hour: 1,
    orgIds: ['org-s1', 'org-s2', 'org-s3', 'org-s4'],
    counts: [15, 7, 7, 7],
    jobId: 'cat-slow-1',
    initialReadMs: 7500,
  });
  expect(multi).toEqual({ midElapsed: multi.midElapsed, midJobs: 0, endJobs: 7 });
  expect(multi.midElapsed).toBeLessThanOrEqual(150);

  const zeroFirst = await makeSlowCatalogCase({
    hour: 2,
    orgIds: ['org-s-zero'],
    counts: zeroCounts,
    jobId: 'cat-slow-zero',
    initialReadMs: 150_000,
    wakeReadMs: 1000,
  });
  expect([zeroFirst.midJobs, zeroFirst.endJobs]).toEqual([0, 7]);
});

test('50-board Lever catalog and 4-org 1s watched pulls stay inside 150s and 240s shared deadlines', async () => {
  const catSetup = makeLeverCatalog(50, (b, url, i, slug) => {
    b.answer(url, leverJson(slug, swePostings(15, 50_000 + i * 20)));
  });
  const catClock = catClockStart(3);
  const catDec = slowDecisionLayer(catClock, 30_000);
  const catElapsed = await runTimedLever(
    catSetup,
    catClock,
    [],
    Effect.gen(function* () {
      yield* seedCatalogOrgs([orgActor('org-lever')]);
      yield* runOnce(readCatalog, 'cat-lever-50');
      return catClock.elapsedSec();
    }),
    catDec.layer,
  );
  expect(catElapsed).toBeLessThanOrEqual(150);
  expect(catDec.calls()).toBe(4);

  const pullBoardsMock = fakeBoards();
  const pullUrl = 'https://job-boards.greenhouse.io/slowpull';
  pullBoardsMock.answer(pullUrl, greenhouseJson('slowpull', swePostings(23, 60_000)));
  const pullClock = catClockStart(4);
  const pullDec = slowDecisionLayer(pullClock, 30_000);
  const pullOut = await Effect.runPromise(
    Effect.gen(function* () {
      for (const actor of ['org-p1', 'org-p2', 'org-p3', 'org-p4'].map(orgActor)) {
        yield* seedOrgBank(actor);
        yield* actAs(actor, addCompanyServer, { id: 'c1', name: 'SlowPull', boardUrl: pullUrl });
      }
      yield* runPullJob(null, 'pull-slow-multi');
      return { calls: pullDec.calls(), elapsedSec: pullClock.elapsedSec() };
    }).pipe(
      Effect.provide(
        withTimedBoards(
          JobsTest(pullBoardsMock, undefined, noSources(), pullDec.layer),
          pullClock,
          1000,
        ),
      ),
      Effect.provideService(Clock.Clock, pullClock.clock),
    ),
  );
  expect(pullOut.elapsedSec).toBeLessThanOrEqual(240);
  expect(pullOut.calls).toBe(7);
});

const gapsAtLeast1s = (times: ReadonlyArray<number>) =>
  times.slice(1).every((ts, i) => ts - (times[i] ?? 0) >= 1000);

const catalogSnap = (
  db: Parameters<typeof findSource>[0],
  orgIds: ReadonlyArray<string>,
  nowMs: number,
) => Effect.all(orgIds.map((id) => findSource(db, id, 'catalog', new Date(nowMs))));

test('Lever catalog enforces 1s cadence across failures, 29.25s batch budget edge, and orgs', async () => {
  const failSetup = makeLeverCatalog(50, (b, url) => b.fail(url, 'no-answer'));
  const failClock = catClockStart(5);
  const failTimes: Array<number> = [];
  const failOut = await runTimedLever(
    failSetup,
    failClock,
    failTimes,
    Effect.gen(function* () {
      yield* seedCatalogOrgs([orgActor('org-lfail')]);
      yield* runOnce(readCatalog, 'cat-lever-fail');
      const [src] = yield* catalogSnap(yield* Database, ['org-lfail'], failClock.nowMs());
      return { elapsed: failClock.elapsedSec(), cursor: src?.cursor, problem: src?.problem };
    }),
  );
  expect(failTimes).toHaveLength(50);
  expect(gapsAtLeast1s(failTimes)).toBe(true);
  expect(failOut).toEqual({ elapsed: 49, cursor: doneCursor, problem: 'no-answer' });

  const edgeSetup = makeLeverCatalog(50, (b, url, i, slug) => {
    b.answer(url, leverJson(slug, i < 4 ? swePostings(7, 70_000 + i * 20) : []));
  });
  const edgeClock = catClockStart(6);
  const edgeDec = slowDecisionLayer(edgeClock, 29_250);
  const edgeTimes: Array<number> = [];
  const edgeOut = await runTimedLever(
    edgeSetup,
    edgeClock,
    edgeTimes,
    Effect.gen(function* () {
      const db = yield* Database;
      yield* seedCatalogOrgs(['org-l1', 'org-l2'].map(orgActor));
      yield* runOnce(readCatalog, 'cat-lever-edge');
      const mid = yield* catalogSnap(db, ['org-l1', 'org-l2'], edgeClock.nowMs());
      const [midElapsed, midCount] = [edgeClock.elapsedSec(), edgeTimes.length];
      edgeClock.advance(60_000);
      yield* runDueJobs<JobServicesOf<[typeof readCatalog]>>([readCatalog]);
      const end = yield* catalogSnap(db, ['org-l1', 'org-l2'], edgeClock.nowMs());
      return {
        midElapsed,
        midCount,
        midCursors: mid.map((s) => s.cursor),
        endCursors: end.map((s) => s.cursor),
        endProgress: end.map((s) => s.progress),
      };
    }),
    edgeDec.layer,
  );
  expect(edgeOut).toEqual({
    midElapsed: 120,
    midCount: 4,
    midCursors: ['lever:lev03', ''],
    endCursors: [doneCursor, 'lever:lev03'],
    endProgress: [50, 4],
  });
  expect(gapsAtLeast1s(edgeTimes.slice(0, 4))).toBe(true);
  expect(gapsAtLeast1s(edgeTimes.slice(4, 50))).toBe(true);
  expect(gapsAtLeast1s(edgeTimes.slice(50, 54))).toBe(true);
});
