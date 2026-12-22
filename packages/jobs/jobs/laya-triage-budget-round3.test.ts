import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as Actor from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import * as Discovered from '@repo/jobs/jobs/discovered';
import type { Found } from '@repo/jobs/jobs/discovered';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import * as BoardSummaries from '@repo/jobs/repo/board-summaries';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Screened from '@repo/jobs/repo/screened';
import * as Sources from '@repo/jobs/repo/sources';
import * as Catalog from '@repo/jobs/service/catalog';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as JobsModule from '@repo/jobs/testing/jobs';
import { DecisionModel } from '@repo/model/service/decision-model';
import type { DecisionAnswer, DecisionState } from '@repo/model/service/decision-model';
import * as Decision from '@repo/model/testing/decision';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunner from '@repo/sync/runtime/job-runner.server';
import * as DatabaseModule from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Clock, Effect, Layer } from 'effect';

const org = Actor.testActor.organizationId;
let seq = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 13, 19, 0, seq++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLogModule.EventLog;
    return yield* log.commit(org, `r3-budget:${seq++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: Actor.testActor }),
    );
  });
}

const seedBank = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather',
    title: 'Software Engineer',
    start: '2021-01',
  });
  yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Core API' });
  yield* act(addFactServer, {
    id: 'f1',
    projectId: 'p1',
    text: 'Built TypeScript services for production APIs.',
  });
});

function choice(
  selected: string,
  probs: Readonly<globalThis.Record<string, number>>,
  confidence = 0.9,
): Readonly<globalThis.Record<string, DecisionAnswer>> {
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
    return choice('software_engineering', { software_engineering: 0.96, data_ml_ai: 0.04 });
  }
  const title = (state['title'] ?? '').toLowerCase();
  if (title.includes('assistant')) {
    return choice('admin_support_operations', {
      admin_support_operations: 0.96,
      software_engineering: 0.01,
    });
  }
  return choice('software_engineering', { software_engineering: 0.92, data_ml_ai: 0.06 });
}

function makeManualClock(startMs: number) {
  let nowMs = startMs;
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => nowMs,
    currentTimeMillis: Effect.sync(() => nowMs),
    currentTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
    currentTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
    monotonicTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
    monotonicTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
    sleep: () => Effect.void,
  };
  return {
    clock,
    advance: (ms: number) => {
      nowMs += ms;
    },
  };
}

function slowDecisionLayer(clock: ReturnType<typeof makeManualClock>) {
  let batchCalls = 0;
  const base = Decision.fakeDecisionModel(layaEvaluator);
  const layer = Layer.effect(
    DecisionModel,
    Effect.gen(function* () {
      const inner = yield* DecisionModel;
      return {
        ...inner,
        decideBatch: (request) =>
          Effect.gen(function* () {
            batchCalls += 1;
            clock.advance(30_000);
            return yield* inner.decideBatch(request);
          }),
      };
    }),
  ).pipe(Layer.provide(base.layer));
  return { layer, calls: () => batchCalls };
}

function mixedPostings(offset: number) {
  return globalThis.Array.from({ length: 32 }, (_, idx) => ({
    id: String(offset + idx),
    title: idx % 4 === 0 ? `Office Assistant ${idx}` : `Software Engineer ${idx}`,
    place: 'Remote',
    html: '<p>Collaborate across teams and execute daily responsibilities.</p>',
  }));
}

test('readCatalog and pullBoards stop screening within alarm budget, cache progress, hold cursor/enqueue continuation, and complete next wake', async () => {
  const boards = JobsModule.fakeBoards();
  const catUrl = 'https://boards.greenhouse.io/stripe';
  const pullUrl = 'https://job-boards.greenhouse.io/giantco';
  boards.answer(catUrl, Fixtures.greenhouseJson('stripe', mixedPostings(10_000)));
  boards.answer(pullUrl, Fixtures.greenhouseJson('giantco', mixedPostings(20_000)));

  const catStart = Date.UTC(2026, 11, 13, 19, 0, 0);
  const catClock = makeManualClock(catStart);
  const catDecision = slowDecisionLayer(catClock);
  const catOut = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      yield* seedBank;
      yield* act(editPreferencesServer, { titleWords: ['engineer', 'assistant'] });

      yield* Discovery.runOnce(ReadCatalog.readCatalog, 'cat-budget-1');
      const midCalls = catDecision.calls();
      const midJobs = (yield* Jobs.readJobs(db, org)).jobs.length;
      const midScreened = (yield* Screened.readScreened(db, org)).length;
      const midSummaries = (yield* BoardSummaries.readBoardSummaries(db, 'org-test')).filter(
        (s) => s.organizationId === org,
      ).length;
      const midSource = yield* Sources.findSource(db, org, 'catalog', new Date(catStart));

      catClock.advance(60_000);
      yield* JobRunner.runDueJobs<JobServicesOf<[typeof ReadCatalog.readCatalog]>>([
        ReadCatalog.readCatalog,
      ]);
      const endJobs = (yield* Jobs.readJobs(db, org)).jobs.length;
      const endScreened = (yield* Screened.readScreened(db, org)).length;
      const endSource = yield* Sources.findSource(db, org, 'catalog', new Date(catStart + 300_000));
      return {
        midCalls,
        midJobs,
        midScreened,
        midSummaries,
        midCursor: midSource.cursor,
        endJobs,
        endScreened,
        endCursor: endSource.cursor,
      };
    }).pipe(
      Effect.provide(
        JobsModule.JobsTest(
          boards,
          undefined,
          { ...JobsModule.noSources(), catalog: Catalog.catalogOf('greenhouse\tstripe\tStripe') },
          catDecision.layer,
        ),
      ),
      Effect.provideService(Clock.Clock, catClock.clock),
    ),
  );
  expect(catOut.midCalls).toBe(3);
  expect(catOut.midScreened).toBe(23);
  expect(catOut.midJobs).toBe(17);
  expect(catOut.midSummaries).toBe(1);
  expect(catOut.midCursor).toBe('');
  expect(catOut.endJobs).toBe(24);
  expect(catOut.endScreened).toBe(32);
  expect(catOut.endCursor).toBe('~done');

  const pullClock = makeManualClock(Date.UTC(2026, 11, 13, 20, 0, 0));
  const pullDecision = slowDecisionLayer(pullClock);
  const pullOut = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      yield* seedBank;
      yield* act(editPreferencesServer, { titleWords: ['engineer', 'assistant'] });
      yield* act(addCompanyServer, { id: 'c1', name: 'GiantCo', boardUrl: pullUrl });
      yield* JobRunner.runDueJobs<JobServicesOf<[typeof PullBoards.pullBoards]>>([
        PullBoards.pullBoards,
      ]);

      const midCalls = pullDecision.calls();
      const midJobs = (yield* Jobs.readJobs(db, org)).jobs.length;
      const midScreened = (yield* Screened.readScreened(db, org)).length;

      pullClock.advance(60_000);
      yield* JobRunner.runDueJobs<JobServicesOf<[typeof PullBoards.pullBoards]>>([
        PullBoards.pullBoards,
      ]);
      const endJobs = (yield* Jobs.readJobs(db, org)).jobs.length;
      const endScreened = (yield* Screened.readScreened(db, org)).length;
      return { midCalls, midJobs, midScreened, endJobs, endScreened };
    }).pipe(
      Effect.provide(
        JobsModule.JobsTest(boards, undefined, JobsModule.noSources(), pullDecision.layer),
      ),
      Effect.provideService(Clock.Clock, pullClock.clock),
    ),
  );
  expect(pullOut.midCalls).toBe(3);
  expect(pullOut.midScreened).toBe(23);
  expect(pullOut.midJobs).toBe(17);
  expect(pullOut.endJobs).toBe(24);
  expect(pullOut.endScreened).toBe(32);

  const hnClock = makeManualClock(Date.UTC(2026, 11, 13, 21, 0, 0));
  const hnDecision = slowDecisionLayer(hnClock);
  const foundItems: Found[] = mixedPostings(30_000).map((p, idx) => ({
    source: 'hn',
    postingKey: `hn:${idx}`,
    company: `Co ${idx}`,
    title: p.title,
    place: 'Remote',
    posting: 'Collaborate across teams and execute daily responsibilities.',
    url: `https://news.ycombinator.com/item?id=${idx}`,
    postedAt: '2026-12-13T10:00:00.000Z',
    closesAt: '',
    workplace: 'Remote',
    employment: 'Full-time',
    department: 'Engineering',
    pay: '',
  }));
  const hnOut = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      yield* seedBank;
      yield* act(editPreferencesServer, { titleWords: ['engineer', 'assistant'] });
      yield* Discovered.commitFound(org, 'jobs/hn:budget', foundItems, yield* Discovered.now);
      const { jobs } = yield* Jobs.readJobs(db, org);
      const screened = (yield* Screened.readScreened(db, org)).length;
      return { calls: hnDecision.calls(), jobsCount: jobs.length, screened };
    }).pipe(
      Effect.provide(
        JobsModule.JobsTest(
          JobsModule.fakeBoards(),
          undefined,
          JobsModule.noSources(),
          hnDecision.layer,
        ),
      ),
      Effect.provideService(Clock.Clock, hnClock.clock),
    ),
  );
  expect(hnOut.calls).toBe(3);
  expect(hnOut.screened).toBe(23);
  expect(hnOut.jobsCount).toBe(26);
});
