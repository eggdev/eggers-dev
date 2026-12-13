import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { testActor } from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { pullNowServer } from '@repo/jobs/commands/pull-now.server';
import { rateJobServer } from '@repo/jobs/commands/rate-job.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { blankFit, checkModel, rateJobs, rateNewJobs, ratedPerDay } from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { writeResumes } from '@repo/jobs/jobs/write-resume';
import { findFit, ratingsSince, readFits, saveFit } from '@repo/jobs/repo/fits';
import { findResume } from '@repo/jobs/repo/resumes';
import { greenhouseJson } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards, noSources } from '@repo/jobs/testing/jobs';
import { DecisionModel } from '@repo/model/service/decision-model';
import type { DecisionAnswer, DecisionState } from '@repo/model/service/decision-model';
import { fakeDecisionModel } from '@repo/model/testing/decision';
import { fakeModel } from '@repo/model/testing/model';
import { DecisionFailed } from '@repo/model/types/decision-failed';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Deferred, Effect, Fiber, Layer } from 'effect';

const org = testActor.organizationId;
let seq = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 13, 17, 0, seq++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    return yield* log.commit(org, `r2-cap:${seq++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: testActor }),
    );
  });
}

const allJobs = [pullBoards, readPosting, rateJobs, rateNewJobs, checkModel, writeResumes];
const runJobs = runDueJobs<JobServicesOf<typeof allJobs>>(allJobs);
const drainJobs = Effect.andThen(runJobs, runJobs);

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
  probs: Readonly<Record<string, number>>,
  confidence = 0.88,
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

function evaluator(state: DecisionState) {
  if (typeof state === 'string') {
    return choice('other', { other: 0.9 });
  }
  if ('target_titles' in state || 'roles' in state || 'headline' in state) {
    return choice('software_engineering', { software_engineering: 0.96 });
  }
  const title = (state.title ?? '').toLowerCase();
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

test('saving a job during an active Maybe quick screen queues deep upgrade and writes resume once deep finishes', async () => {
  const boards = fakeBoards();
  const board = 'https://job-boards.greenhouse.io/ottermile';
  boards.answer(
    board,
    greenhouseJson('ottermile', [
      {
        id: '31',
        title: 'Maybe-Fit InFlight Engineer',
        place: 'Remote',
        html: '<p>Build queues.</p>',
      },
    ]),
  );
  const enteredQuick = Deferred.makeUnsafe<boolean>();
  const holdQuick = Deferred.makeUnsafe<boolean>();
  const baseDecision = fakeDecisionModel(evaluator);
  let decisionCalls = 0;
  const pausedDecisionLayer = Layer.effect(
    DecisionModel,
    Effect.gen(function* () {
      const inner = yield* DecisionModel;
      return {
        ...inner,
        decideBatch: (req) =>
          Effect.gen(function* () {
            decisionCalls += 1;
            if (decisionCalls === 1) {
              return yield* Effect.fail(new DecisionFailed({ problem: 'busy', detail: 'warmup' }));
            }
            if (decisionCalls === 2) {
              yield* Deferred.succeed(enteredQuick, true);
              yield* Deferred.await(holdQuick);
            }
            return yield* inner.decideBatch(req);
          }),
      };
    }),
  ).pipe(Layer.provide(baseDecision.layer));

  const model = fakeModel();
  model.answer(
    deepFitJson,
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Result',
            text: 'Reduced tail latency by 45 percent in production services.',
          },
        ],
      },
    },
    { json: { summary: [] } },
  );

  const out = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* Database;
        yield* seedBank;
        yield* act(addCompanyServer, { id: 'c1', name: 'Ottermile', boardUrl: board });
        // Fail open during discovery so rateNewJobs enters Stage-1 quick screen.
        yield* runJobs;
        const jobId = 'pull:greenhouse:ottermile:31';
        expect(yield* findFit(db, org, jobId)).toBeUndefined();

        const worker = yield* Effect.forkScoped(runJobs);
        yield* Deferred.await(enteredQuick);
        expect(yield* findFit(db, org, jobId)).toMatchObject({ state: 'rating', depth: 'quick' });

        yield* act(setStageServer, { id: jobId, stage: 'Saved' });
        yield* Deferred.succeed(holdQuick, true);
        yield* Fiber.join(worker);

        const afterQuick = yield* findFit(db, org, jobId);
        expect(afterQuick).toMatchObject({
          state: 'rated',
          depth: 'quick',
          recommendation: 'Maybe',
        });

        // Upgrade quick fit to deep, then execute queued resume writer.
        yield* runJobs;
        const afterDeep = yield* findFit(db, org, jobId);
        yield* runJobs;
        const resume = yield* findResume(db, org, jobId);
        return { afterDeep, resume };
      }).pipe(Effect.provide(JobsTest(boards, model.layer, noSources(), pausedDecisionLayer))),
    ),
  );
  expect(out.afterDeep).toMatchObject({ state: 'rated', depth: 'deep' });
  expect(out.resume).toMatchObject({ state: 'ready' });
});

test('daily cap counts failed quick->deep calls and 26 Maybe jobs never send the 26th straight to deep', async () => {
  const boards = fakeBoards();
  const board = 'https://job-boards.greenhouse.io/ottermile';
  boards.answer(
    board,
    greenhouseJson('ottermile', [
      { id: '201', title: 'Apply-Fit One Engineer', place: 'Remote', html: '<p>Build queues.</p>' },
      { id: '202', title: 'Maybe-Fit Two Engineer', place: 'Remote', html: '<p>Build queues.</p>' },
    ]),
  );
  const decision = fakeDecisionModel(evaluator);
  const model = fakeModel();
  model.answer({ problem: 'unreadable' }, { problem: 'unreadable' });

  const capOut = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      yield* seedBank;
      const now = new Date();
      for (let i = 0; i < ratedPerDay - 1; i += 1) {
        yield* saveFit(db, {
          ...blankFit(org, `cap-${i}`, now),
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
      // Discovery + Stage 2 attempts 201 deep upgrade -> unreadable -> restores quick fit.
      yield* drainJobs;

      const sinceDay = new Date(now.getTime() - 86_400_000);
      const afterFirstFail = yield* ratingsSince(db, org, sinceDay);
      expect(afterFirstFail).toBe(100);
      expect(yield* findFit(db, org, 'pull:greenhouse:ottermile:201')).toMatchObject({
        state: 'rated',
        depth: 'quick',
      });

      yield* act(rateJobServer, { id: 'pull:greenhouse:ottermile:202' });
      yield* drainJobs;
      const afterSecondFail = yield* ratingsSince(db, org, sinceDay);
      const callsBeforeZeroRoom = model.requests.length;

      boards.answer(
        board,
        greenhouseJson('ottermile', [
          {
            id: '201',
            title: 'Apply-Fit One Engineer',
            place: 'Remote',
            html: '<p>Build queues.</p>',
          },
          {
            id: '202',
            title: 'Maybe-Fit Two Engineer',
            place: 'Remote',
            html: '<p>Build queues.</p>',
          },
          {
            id: '203',
            title: 'Apply-Fit Three Engineer',
            place: 'Remote',
            html: '<p>Build queues.</p>',
          },
        ]),
      );
      yield* act(pullNowServer, {});
      yield* drainJobs;
      return {
        afterFirstFail,
        afterSecondFail,
        callsDuringZeroRoom: model.requests.length - callsBeforeZeroRoom,
      };
    }).pipe(Effect.provide(JobsTest(boards, model.layer, noSources(), decision.layer))),
  );
  expect(capOut).toEqual({ afterFirstFail: 100, afterSecondFail: 101, callsDuringZeroRoom: 0 });

  // 26 unrated Found jobs + healthy classifier returning Maybe -> all 26 quick screens via continuation, 0 deep calls.
  const twentySix = Array.from({ length: 26 }, (_, idx) => ({
    id: String(300 + idx),
    title: `Maybe-Fit Engineer ${idx}`,
    place: 'Remote',
    html: '<p>Build backend APIs.</p>',
  }));
  const twentySixBoards = fakeBoards();
  twentySixBoards.answer(board, greenhouseJson('ottermile', twentySix));
  const baseDecision = fakeDecisionModel(evaluator);
  let batchNo = 0;
  const pullFailRatePassLayer = Layer.effect(
    DecisionModel,
    Effect.gen(function* () {
      const inner = yield* DecisionModel;
      return {
        ...inner,
        decideBatch: (req) => {
          batchNo += 1;
          if (batchNo === 1) {
            return Effect.fail(new DecisionFailed({ problem: 'busy', detail: 'warmup' }));
          }
          return inner.decideBatch(req);
        },
      };
    }),
  ).pipe(Layer.provide(baseDecision.layer));

  const twentySixModel = fakeModel();
  const twentySixOut = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* act(addCompanyServer, { id: 'c1', name: 'Ottermile', boardUrl: board });
      for (let step = 0; step < 8; step += 1) {
        if ((yield* runJobs) === 0) {
          break;
        }
      }
      const db = yield* Database;
      const fits = yield* readFits(db, org);
      return {
        quickCount: fits.filter((fit) => fit.state === 'rated' && fit.depth === 'quick').length,
        totalFits: fits.length,
        requests: twentySixModel.requests.length,
      };
    }).pipe(
      Effect.provide(
        JobsTest(twentySixBoards, twentySixModel.layer, noSources(), pullFailRatePassLayer),
      ),
    ),
  );
  expect(twentySixOut).toEqual({ quickCount: 26, totalFits: 26, requests: 0 });
});
