import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as Actor from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Fits from '@repo/jobs/repo/fits';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs from '@repo/jobs/testing/jobs';
import type { DecisionAnswer, DecisionState } from '@repo/model/service/decision-model';
import * as ModelModule from '@repo/model/service/model';
import * as Decision from '@repo/model/testing/decision';
import * as Model4 from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunner from '@repo/sync/runtime/job-runner.server';
import * as SyncDb from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Deferred, Effect, Fiber, Layer, Clock } from 'effect';

const org = Actor.testActor.organizationId;
let seq = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 13, 16, 0, seq++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLogModule.EventLog;
    return yield* log.commit(org, `r2-retry:${seq++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: Actor.testActor }),
    );
  });
}

const allJobs = [
  PullBoards.pullBoards,
  readPosting,
  RateJob.rateJobs,
  RateJob.rateNewJobs,
  RateJob.checkModel,
  WriteResume.writeResumes,
];
const runJobs = JobRunner.runDueJobs<JobServicesOf<typeof allJobs>>(allJobs);
const drainJobs = Effect.andThen(runJobs, runJobs);

function clockAfterLock(live: Clock.Clock): Clock.Clock {
  const late = () => live.currentTimeMillisUnsafe() + 6 * 60 * 1000;
  const lateNanos = () => BigInt(late()) * 1_000_000n;
  return {
    currentTimeMillisUnsafe: late,
    currentTimeMillis: Effect.sync(late),
    currentTimeNanosUnsafe: lateNanos,
    currentTimeNanos: Effect.sync(lateNanos),
    monotonicTimeNanosUnsafe: () => live.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: live.monotonicTimeNanos,
    sleep: (duration) => live.sleep(duration),
  };
}

const seedBank = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather',
    title: 'Software Engineer',
    start: '2021-01',
  });
  yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Queue Engine' });
  yield* act(addFactServer, {
    id: 'f1',
    projectId: 'p1',
    text: 'Reduced tail latency by 45 percent in production services.',
  });
});

function choice(
  selected: string,
  probs: Readonly<globalThis.Record<string, number>>,
  confidence = 0.88,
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

function evaluator(state: DecisionState) {
  if (typeof state === 'string') {
    return choice('other', { other: 0.9 });
  }
  if ('target_titles' in state || 'roles' in state || 'headline' in state) {
    return choice('software_engineering', { software_engineering: 0.96 });
  }
  const title = (state['title'] ?? '').toLowerCase();
  if (title.includes('apply-fit')) {
    return choice('software_engineering', { software_engineering: 0.92, other: 0.08 }, 0.92);
  }
  return choice('software_engineering', { software_engineering: 0.45, other: 0.55 }, 0.62);
}

const deepFitJson = {
  json: {
    score: 8,
    recommendation: 'Apply',
    summary: 'Your latency work aligns.',
    strengths: [{ text: 'Reduced tail latency by 45 percent.', facts: ['F1'] }],
    gaps: [],
    promptAlerts: [],
  },
};

test('retry of claimed Saved upgrade restores quick fit on error and retry of claimed rateNewJobs finishes deep even at daily cap', async () => {
  const boards = Jobs.fakeBoards();
  const board = 'https://job-boards.greenhouse.io/ottermile';
  boards.answer(
    board,
    Fixtures.greenhouseJson('ottermile', [
      { id: '1', title: 'Maybe-Fit Engineer', place: 'Remote', html: '<p>Build APIs.</p>' },
      { id: '2', title: 'Apply-Fit Engineer', place: 'Remote', html: '<p>Build APIs.</p>' },
    ]),
  );

  // Case A: interrupted Saved quick->deep upgrade retried with model error keeps quick fit.
  const enteredSaved = Deferred.makeUnsafe<boolean>();
  const holdSaved = Deferred.makeUnsafe<boolean>();
  const modelSaved = Model4.fakeModel();
  modelSaved.answer(deepFitJson, { problem: 'no-answer' });
  let savedDeepCalls = 0;
  const savedModelLayer = Layer.effect(
    ModelModule.Model,
    Effect.gen(function* () {
      const inner = yield* ModelModule.Model;
      return {
        ...inner,
        ask: (req) =>
          Effect.gen(function* () {
            savedDeepCalls += 1;
            if (savedDeepCalls === 2) {
              yield* Deferred.succeed(enteredSaved, true);
              yield* Deferred.await(holdSaved);
            }
            return yield* inner.ask(req);
          }),
      };
    }),
  ).pipe(Layer.provide(modelSaved.layer));

  const decision = Decision.fakeDecisionModel(evaluator);
  const runSavedRetry = JobRunner.runDueJobs<JobServicesOf<typeof allJobs>>(allJobs);

  const savedOutcome = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* SyncDb.Database;
        yield* seedBank;
        yield* act(addCompanyServer, { id: 'c1', name: 'Ottermile', boardUrl: board });
        yield* drainJobs;
        const jobId = 'pull:greenhouse:ottermile:1';
        const initialQuick = yield* Fits.findFit(db, org, jobId);

        yield* act(setStageServer, { id: jobId, stage: 'Saved' });
        const worker = yield* Effect.forkScoped(runSavedRetry);
        yield* Deferred.await(enteredSaved);
        yield* Fiber.interrupt(worker);

        expect((yield* Fits.findFit(db, org, jobId))?.state).toBe('rating');
        const expired = clockAfterLock(yield* Clock.Clock);
        yield* runSavedRetry.pipe(Effect.provideService(Clock.Clock, expired));
        return { initialQuick, restored: yield* Fits.findFit(db, org, jobId) };
      }).pipe(
        Effect.provide(Jobs.JobsTest(boards, savedModelLayer, Jobs.noSources(), decision.layer)),
      ),
    ),
  );
  expect(savedOutcome.restored).toMatchObject({
    state: 'rated',
    depth: 'quick',
    score: savedOutcome.initialQuick?.score,
  });

  // Case B: interrupted rateNewJobs quick->deep escalation finishes on retry even when cap hit 100.
  const enteredBatch = Deferred.makeUnsafe<boolean>();
  const holdBatch = Deferred.makeUnsafe<boolean>();
  const modelBatch = Model4.fakeModel();
  modelBatch.answer(deepFitJson);
  let batchCalls = 0;
  const batchModelLayer = Layer.effect(
    ModelModule.Model,
    Effect.gen(function* () {
      const inner = yield* ModelModule.Model;
      return {
        ...inner,
        ask: (req) =>
          Effect.gen(function* () {
            batchCalls += 1;
            if (batchCalls === 1) {
              yield* Deferred.succeed(enteredBatch, true);
              yield* Deferred.await(holdBatch);
            }
            return yield* inner.ask(req);
          }),
      };
    }),
  ).pipe(Layer.provide(modelBatch.layer));

  boards.answer(
    board,
    Fixtures.greenhouseJson('ottermile', [
      { id: '99', title: 'Apply-Fit Engineer', place: 'Remote', html: '<p>Build queues.</p>' },
    ]),
  );

  const batchOutcome = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* SyncDb.Database;
        yield* seedBank;
        const now = new Date();
        for (let i = 0; i < RateJob.ratedPerDay - 1; i += 1) {
          yield* Fits.saveFit(db, {
            ...RateJob.blankFit(org, `quota-${i}`, now),
            state: 'rated',
            depth: 'deep',
            score: 7,
            recommendation: 'Apply',
            summary: 'ok',
            grade: 'B',
            level: 'match',
            bankVersion: 'v1',
            deepRequestedAt: now,
            ratedAt: now,
          });
        }
        yield* act(addCompanyServer, { id: 'c1', name: 'Ottermile', boardUrl: board });
        yield* runJobs;
        const worker = yield* Effect.forkScoped(runJobs);
        yield* Deferred.await(enteredBatch);
        yield* Fiber.interrupt(worker);

        const jobId = 'pull:greenhouse:ottermile:99';
        expect(yield* Fits.findFit(db, org, jobId)).toMatchObject({
          state: 'rating',
          depth: 'quick',
        });
        expect(yield* Fits.ratingsSince(db, org, new Date(now.getTime() - 86_400_000))).toBe(
          RateJob.ratedPerDay,
        );

        const expired = clockAfterLock(yield* Clock.Clock);
        yield* runJobs.pipe(Effect.provideService(Clock.Clock, expired));
        return yield* Fits.findFit(db, org, jobId);
      }).pipe(
        Effect.provide(Jobs.JobsTest(boards, batchModelLayer, Jobs.noSources(), decision.layer)),
      ),
    ),
  );
  expect(batchOutcome).toMatchObject({ state: 'rated', depth: 'deep', recommendation: 'Apply' });
});
