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
import { recordDeepAttempt } from '@repo/jobs/repo/deep-attempts';
import { findFit, ratingsSince, saveFit } from '@repo/jobs/repo/fits';
import { saveJob, unappliedJob } from '@repo/jobs/repo/jobs';
import { greenhouseJson } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards, noSources } from '@repo/jobs/testing/jobs';
import type { DecisionAnswer, DecisionState } from '@repo/model/service/decision-model';
import { fakeDecisionModel } from '@repo/model/testing/decision';
import { fakeModel } from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const org = testActor.organizationId;
let seq = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 13, 19, 0, seq++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    return yield* log.commit(org, `r3c:${seq++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: testActor }),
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
  const title = (state.title ?? '').toLowerCase();
  if (title.includes('apply-fit')) {
    return choice('software_engineering', { software_engineering: 0.94, data_ml_ai: 0.06 }, 0.92);
  }
  if (title.includes('maybe')) {
    return choice(
      'software_engineering',
      { software_engineering: 0.4, product_design: 0.35, other: 0.25 },
      0.6,
    );
  }
  return choice('software_engineering', { software_engineering: 0.9, data_ml_ai: 0.1 }, 0.85);
}

test('daily deep cap counts repeated failed Saved upgrades on the exact same job and blocks once at 100', async () => {
  const boards = fakeBoards();
  const board = 'https://job-boards.greenhouse.io/ottermile';
  boards.answer(
    board,
    greenhouseJson('ottermile', [
      { id: '401', title: 'Maybe One Engineer', place: 'Remote', html: '<p>Build APIs.</p>' },
    ]),
  );
  const decision = fakeDecisionModel(layaEvaluator);
  const allJobs = [pullBoards, readPosting, rateJobs, rateNewJobs, checkModel, writeResumes];
  const runJobs = runDueJobs<JobServicesOf<typeof allJobs>>(allJobs);
  const drain = Effect.gen(function* () {
    for (let step = 0; step < 8; step += 1) {
      if ((yield* runJobs) === 0) {
        break;
      }
    }
  });

  const runSameJobTest = (preSeedCount: number) => {
    const model = fakeModel();
    model.answer({ problem: 'unreadable' }, { problem: 'unreadable' });
    return Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* Database;
        yield* seedBank;
        const nowDate = new Date();
        for (let i = 0; i < preSeedCount; i += 1) {
          yield* saveFit(db, {
            ...blankFit(org, `pre-${i}`, nowDate),
            state: 'rated',
            depth: 'deep',
            score: 7,
            recommendation: 'Apply',
            summary: 'ok',
            grade: 'B',
            level: 'match',
            bankVersion: 'v1',
            deepRequestedAt: nowDate,
            ratedAt: nowDate,
          });
        }
        yield* act(addCompanyServer, { id: 'c1', name: 'Ottermile', boardUrl: board });
        yield* drain;

        const sinceDay = new Date(nowDate.getTime() - 86_400_000);
        const job401 = 'pull:greenhouse:ottermile:401';
        yield* act(setStageServer, { id: job401, stage: 'Saved' });
        yield* drain;
        const afterFirstSave = yield* ratingsSince(db, org, sinceDay);

        yield* act(setStageServer, { id: job401, stage: 'Found' });
        yield* act(setStageServer, { id: job401, stage: 'Saved' });
        yield* drain;
        const afterSecondSave = yield* ratingsSince(db, org, sinceDay);

        expect(yield* findFit(db, org, job401)).toMatchObject({ state: 'rated', depth: 'quick' });
        const callsAfterTwo = model.requests.length;
        boards.answer(
          board,
          greenhouseJson('ottermile', [
            { id: '401', title: 'Maybe One Engineer', place: 'Remote', html: '<p>Build APIs.</p>' },
            { id: '402', title: 'Apply-Fit Engineer', place: 'Remote', html: '<p>Build APIs.</p>' },
          ]),
        );
        yield* act(pullNowServer, {});
        yield* drain;
        return {
          afterFirstSave,
          afterSecondSave,
          callsAfterTwo,
          callsAfterPull: model.requests.length - callsAfterTwo,
        };
      }).pipe(Effect.provide(JobsTest(boards, model.layer, noSources(), decision.layer))),
    );
  };

  expect(await runSameJobTest(0)).toEqual({
    afterFirstSave: 1,
    afterSecondSave: 2,
    callsAfterTwo: 2,
    callsAfterPull: 1,
  });

  boards.answer(
    board,
    greenhouseJson('ottermile', [
      { id: '401', title: 'Maybe One Engineer', place: 'Remote', html: '<p>Build APIs.</p>' },
    ]),
  );
  expect(await runSameJobTest(ratedPerDay - 1)).toEqual({
    afterFirstSave: 100,
    afterSecondSave: 101,
    callsAfterTwo: 2,
    callsAfterPull: 0,
  });
});

test('duplicate jobs_deep_attempts ledger rows with distinct IDs for same (jobId, requestedAt) do not inflate count', async () => {
  const boards = fakeBoards();
  const boardUrl = 'https://job-boards.greenhouse.io/dupledger';
  boards.answer(
    boardUrl,
    greenhouseJson('dupledger', [
      { id: '70000', title: 'Software Engineer', place: 'Remote', html: '<p>Build APIs.</p>' },
    ]),
  );
  const model = fakeModel();
  model.answer({
    json: {
      score: 8,
      recommendation: 'Apply',
      summary: 'Strong fit',
      strengths: [],
      qualifications: [],
      duties: [],
      gaps: [],
      skills: [],
      technologies: [],
      promptAlerts: [],
    },
  });
  const decision = fakeDecisionModel(layaEvaluator);
  const allJobs = [pullBoards, readPosting, rateJobs, rateNewJobs, checkModel, writeResumes];
  const runJobs = runDueJobs<JobServicesOf<typeof allJobs>>(allJobs);
  const drain = Effect.gen(function* () {
    for (let step = 0; step < 6; step += 1) {
      if ((yield* runJobs) === 0) {
        break;
      }
    }
  });

  const out = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      yield* seedBank;
      const nowDate = new Date();
      const legacyAt = new Date(nowDate.getTime() - 60_000);
      yield* saveJob(db, {
        ...unappliedJob,
        id: 'pre-0',
        organizationId: org,
        company: 'LegacyCo',
        title: 'Software Engineer',
        place: 'Remote',
        posting: 'Build TypeScript APIs.',
        url: 'https://example.com/pre-0',
        source: 'typed',
        postingKey: '',
        companyId: '',
        stage: 'Found',
        listed: true,
        readState: 'done',
        readProblem: '',
        foundAt: legacyAt,
        updatedAt: legacyAt,
      });
      for (let i = 0; i < ratedPerDay - 1; i += 1) {
        yield* saveFit(db, {
          ...blankFit(org, `pre-${i}`, legacyAt),
          state: 'rated',
          depth: 'deep',
          score: 7,
          recommendation: 'Apply',
          summary: 'legacy',
          grade: 'B',
          level: 'match',
          bankVersion: 'v1',
          deepRequestedAt: legacyAt,
          ratedAt: legacyAt,
        });
      }
      const sinceDay = new Date(nowDate.getTime() - 86_400_000);
      yield* act(rateJobServer, { id: 'pre-0' });
      yield* drain;
      const countBeforeDup = yield* ratingsSince(db, org, sinceDay);
      const fit = yield* findFit(db, org, 'pre-0');
      const dupAt = fit?.deepRequestedAt ?? fit?.requestedAt ?? nowDate;
      yield* recordDeepAttempt(db, {
        organizationId: org,
        id: 'dup-attempt-different-id',
        jobId: 'pre-0',
        requestedAt: dupAt,
      });
      const countAfterDup = yield* ratingsSince(db, org, sinceDay);
      const callsBeforePull = model.requests.length;
      yield* act(addCompanyServer, { id: 'c1', name: 'DupLedger', boardUrl });
      yield* act(pullNowServer, {});
      yield* drain;
      return {
        countBeforeDup,
        countAfterDup,
        callsAfterPull: model.requests.length - callsBeforePull,
      };
    }).pipe(Effect.provide(JobsTest(boards, model.layer, noSources(), decision.layer))),
  );
  expect(out).toEqual({ countBeforeDup: 100, countAfterDup: 100, callsAfterPull: 0 });
});
