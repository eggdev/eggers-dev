import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import type { Actor } from '@repo/identity/types/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { readCatalog } from '@repo/jobs/jobs/read-catalog';
import { readJobs } from '@repo/jobs/repo/jobs';
import { catalogOf } from '@repo/jobs/service/catalog';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { runOnce } from '@repo/jobs/testing/discovery';
import { greenhouseJson, leverJson } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards, noSources } from '@repo/jobs/testing/jobs';
import { DecisionModel } from '@repo/model/service/decision-model';
import type { DecisionAnswer, DecisionState } from '@repo/model/service/decision-model';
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
      employer: 'Quillfeather',
      title: 'Software Engineer',
      start: '2021-01',
    });
    yield* actAs(actor, addProjectServer, { id: 'p1', roleId: 'r1', name: 'Core API' });
    yield* actAs(actor, addFactServer, {
      id: 'f1',
      projectId: 'p1',
      text: 'Built TypeScript services for production APIs.',
    });
  });

function choice(
  selected: string,
  probs: Readonly<Record<string, number>>,
  confidence = 0.9,
): Readonly<Record<string, DecisionAnswer>> {
  return {
    job_family: {
      type: 'choice',
      choice: selected,
      probabilities: probs,
      confidence,
      answerConfidence: confidence,
    },
  };
}

function layaEvaluator(state: DecisionState) {
  if (typeof state === 'string') {
    return choice('other', { other: 0.9 });
  }
  if ('target_titles' in state || 'roles' in state || 'headline' in state) {
    return choice('software_engineering', { software_engineering: 0.95, data_ml_ai: 0.05 });
  }
  return choice('software_engineering', { software_engineering: 0.91, data_ml_ai: 0.05 });
}

const liveClock = Effect.runSync(Clock.Clock);

function makeManualClock(startMs: number) {
  let nowMs = startMs;
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => nowMs,
    currentTimeMillis: Effect.sync(() => nowMs),
    currentTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
    currentTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
    monotonicTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
    monotonicTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
    sleep: (duration) =>
      Duration.toMillis(duration) === 1000
        ? Effect.sync(() => {
            nowMs += 1000;
          })
        : liveClock.sleep(duration),
  };
  return {
    clock,
    advance: (ms: number) => {
      nowMs += ms;
    },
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
  onRead?: () => void,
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
              clock.advance(typeof readMs === 'number' ? readMs : readMs());
              onRead?.();
              return yield* inner.readBoard(board, filter);
            }),
        };
      }),
    ),
    baseLayer,
  );
}

function swePostings(count: number, offset: number) {
  return Array.from({ length: count }, (_, idx) => ({
    id: String(offset + idx),
    title: `Software Engineer ${idx}`,
    place: 'Remote',
    html: '<p>Build TypeScript APIs in production.</p>',
  }));
}

function runPullJob(organizationId: string | null, jobId: string) {
  return pullBoards.execute(
    { companyId: '' },
    {
      jobId,
      organizationId,
      attempt: 1,
      commit: () => Effect.die(new Error('pullBoards commits via commitAsSystem.')),
    },
  );
}

function makeSlowCatalogCase(opts: {
  readonly startIso: string;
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
  const clock = makeManualClock(Date.parse(opts.startIso));
  const decision = slowDecisionLayer(clock, 30_000);
  const layer = withTimedBoards(
    JobsTest(
      boards,
      undefined,
      { ...noSources(), catalog: catalogOf('greenhouse\tslowboard\tSlowBoard') },
      decision.layer,
    ),
    clock,
    () => currentReadMs,
    refreshAnswer,
  );
  const orgs = opts.orgIds.map(orgActor);
  const watchOrg = orgs.at(-1)?.organizationId ?? 'org-s1';
  return Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      for (const actor of orgs) {
        yield* seedOrgBank(actor);
        yield* actAs(actor, editPreferencesServer, { titleWords: ['engineer'] });
      }
      yield* runOnce(readCatalog, opts.jobId);
      const midElapsed = clock.elapsedSec();
      const midJobs = (yield* readJobs(db, watchOrg)).jobs.length;
      if (opts.wakeReadMs !== undefined) {
        currentReadMs = opts.wakeReadMs;
      }
      clock.advance(60_000);
      yield* runDueJobs<JobServicesOf<[typeof readCatalog]>>([readCatalog]);
      const endJobs = (yield* readJobs(db, watchOrg)).jobs.length;
      return { midElapsed, midJobs, endJobs };
    }).pipe(Effect.provide(layer), Effect.provideService(Clock.Clock, clock.clock)),
  );
}

test('slow catalog board reads reaching shared budget enqueue continuation and finish on wake', async () => {
  const multi = await makeSlowCatalogCase({
    startIso: '2026-12-14T01:00:00.000Z',
    orgIds: ['org-s1', 'org-s2', 'org-s3', 'org-s4'],
    counts: [15, 7, 7, 7],
    jobId: 'cat-slow-1',
    initialReadMs: 7500,
  });
  expect(multi.midElapsed).toBeLessThanOrEqual(150);
  expect(multi.midJobs).toBe(0);
  expect(multi.endJobs).toBe(7);

  const zeroFirst = await makeSlowCatalogCase({
    startIso: '2026-12-14T02:00:00.000Z',
    orgIds: ['org-s-zero'],
    counts: [7],
    jobId: 'cat-slow-zero',
    initialReadMs: 150_000,
    wakeReadMs: 1000,
  });
  expect(zeroFirst.midJobs).toBe(0);
  expect(zeroFirst.endJobs).toBe(7);
});

test('50-board Lever catalog and 4-org 1s watched pulls stay inside 150s and 240s shared deadlines', async () => {
  const leverBoards = fakeBoards();
  const lines: Array<string> = [];
  for (let i = 0; i < 50; i += 1) {
    const slug = `lev${String(i).padStart(2, '0')}`;
    lines.push(`lever\t${slug}\tLever Co ${i}`);
    leverBoards.answer(
      `https://jobs.lever.co/${slug}`,
      leverJson(slug, swePostings(15, 50_000 + i * 20)),
    );
  }
  const catClock = makeManualClock(Date.UTC(2026, 11, 14, 3, 0, 0));
  const catDec = slowDecisionLayer(catClock, 30_000);
  const actorCat = orgActor('org-lever');
  const catElapsed = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedOrgBank(actorCat);
      yield* actAs(actorCat, editPreferencesServer, { titleWords: ['engineer'] });
      yield* runOnce(readCatalog, 'cat-lever-50');
      return catClock.elapsedSec();
    }).pipe(
      Effect.provide(
        JobsTest(
          leverBoards,
          undefined,
          { ...noSources(), catalog: catalogOf(lines.join('\n')) },
          catDec.layer,
        ),
      ),
      Effect.provideService(Clock.Clock, catClock.clock),
    ),
  );
  expect(catElapsed).toBeLessThanOrEqual(150);
  expect(catDec.calls()).toBe(4);

  const pullBoardsMock = fakeBoards();
  const pullUrl = 'https://job-boards.greenhouse.io/slowpull';
  pullBoardsMock.answer(pullUrl, greenhouseJson('slowpull', swePostings(23, 60_000)));
  const pullClock = makeManualClock(Date.UTC(2026, 11, 14, 4, 0, 0));
  const pullDec = slowDecisionLayer(pullClock, 30_000);
  const pullOrgs = ['org-p1', 'org-p2', 'org-p3', 'org-p4'].map(orgActor);
  const pullOut = await Effect.runPromise(
    Effect.gen(function* () {
      for (const actor of pullOrgs) {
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
