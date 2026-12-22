import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import * as Actor from '@repo/identity/testing/actor';
import { rateJobServer } from '@repo/jobs/commands/rate-job.server';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import * as Model2 from '@repo/model/service/model';
import * as Model3 from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import * as Jobs3 from '@repo/sync/service/jobs';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Clock, Deferred, Effect, Fiber, Layer } from 'effect';

const org = Actor.testActor.organizationId;
let seq = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 12, 22, 0, seq++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `round8:${seq++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
}

function seedBank(suffix: string) {
  return Effect.gen(function* () {
    yield* act(addProjectServer, {
      id: `p-${suffix}`,
      roleId: '',
      name: 'Queue router',
      at: nextAt(),
    });
    yield* act(addFactServer, {
      id: `f-${suffix}`,
      projectId: `p-${suffix}`,
      text: 'Built a Go queue worker across services.',
      at: nextAt(),
    });
  });
}

function baseJob(id: string, now: Date): Parameters<typeof Jobs.saveJob>[1] {
  return {
    ...Jobs.unappliedJob,
    id,
    organizationId: org,
    company: 'Ottermile',
    title: 'Platform Engineer',
    place: 'Remote',
    posting: 'Build distributed queues in Go.',
    url: '',
    source: 'typed',
    postingKey: '',
    companyId: '',
    stage: 'Found',
    listed: true,
    readState: 'done',
    readProblem: '',
    foundAt: now,
    updatedAt: now,
  };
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
    set: (ms: number) => {
      nowMs = ms;
    },
  };
}

function fitJson(score: number, summary: string) {
  return {
    json: {
      score,
      recommendation: 'Apply' as const,
      summary,
      strengths: [],
      qualifications: [],
      duties: [],
      gaps: [],
      skills: [],
      technologies: [],
      promptAlerts: [],
    },
  };
}

test('pre-upgrade rateJobServer manual ratings run immediately instead of being skipped as active elsewhere', () => {
  const t0 = Date.UTC(2026, 11, 12, 22, 5, 0);
  const manualClock = makeManualClock(t0);
  const baseModel = Model3.fakeModel();
  baseModel.answer(
    fitJson(8, 'Pre-upgrade manual first rating.'),
    fitJson(9, 'Pre-upgrade manual re-rating.'),
  );
  const runRate = JobRunnerServer.runDueJobs<JobServicesOf<[typeof RateJob.rateJobs]>>(
    [RateJob.rateJobs],
    1,
  );

  return Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const outbox = yield* Jobs3.Outbox;
      manualClock.set(t0 + 86_400_000);
      yield* seedBank('preup').pipe(Effect.provideService(Clock.Clock, manualClock.clock));

      manualClock.set(t0);
      yield* Jobs.saveJob(db, baseJob('j-pre-first', new Date(t0)));
      yield* Fits.saveFit(db, RateJob.blankFit(org, 'j-pre-first', new Date(t0)));
      yield* outbox
        .enqueue(
          db,
          RateJob.rateJobs,
          { jobId: 'j-pre-first', asked: true },
          { id: 'jobs/rate:pre:first', organizationId: org },
        )
        .pipe(Effect.provideService(Clock.Clock, manualClock.clock));

      manualClock.set(t0 + 1);
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(1);
      expect(yield* Fits.findFit(db, org, 'j-pre-first')).toMatchObject({
        state: 'rated',
        score: 8,
        summary: 'Pre-upgrade manual first rating.',
      });

      const t1 = t0 + 10_000;
      manualClock.set(t1);
      yield* Jobs.saveJob(db, baseJob('j-pre-rerate', new Date(t1)));
      yield* Fits.saveFit(db, {
        ...RateJob.blankFit(org, 'j-pre-rerate', new Date(t1)),
        state: 'rating',
        problem: '',
        score: 5,
        recommendation: 'Maybe',
        summary: 'Older score.',
        ratedAt: new Date(t1 - 60_000),
      });
      yield* outbox
        .enqueue(
          db,
          RateJob.rateJobs,
          { jobId: 'j-pre-rerate', asked: true },
          { id: 'jobs/rate:pre:rerate', organizationId: org },
        )
        .pipe(Effect.provideService(Clock.Clock, manualClock.clock));

      manualClock.set(t1 + 1);
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(2);
      expect(yield* Fits.findFit(db, org, 'j-pre-rerate')).toMatchObject({
        state: 'rated',
        score: 9,
        summary: 'Pre-upgrade manual re-rating.',
      });
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(0);
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), baseModel.layer))),
  );
});

test('interrupted pre-upgrade rateJobServer retry without replacement resumes cleanly after 5 minutes', () => {
  const entered = Deferred.makeUnsafe<boolean>();
  const hold = Deferred.makeUnsafe<boolean>();
  const t0 = Date.UTC(2026, 11, 12, 22, 10, 0);
  const manualClock = makeManualClock(t0);
  const baseModel = Model3.fakeModel();
  baseModel.answer(fitJson(8, 'Recovered pre-upgrade manual rating.'));
  let calls = 0;
  const modelLayer = Layer.effect(
    Model2.Model,
    Effect.gen(function* () {
      const inner = yield* Model2.Model;
      return {
        ...inner,
        ask: (req) =>
          Effect.gen(function* () {
            calls++;
            if (calls === 1) {
              yield* Deferred.succeed(entered, true);
              yield* Deferred.await(hold);
            }
            return yield* inner.ask(req);
          }),
      };
    }),
  ).pipe(Layer.provide(baseModel.layer));

  const runRate = JobRunnerServer.runDueJobs<JobServicesOf<[typeof RateJob.rateJobs]>>(
    [RateJob.rateJobs],
    1,
  );

  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const outbox = yield* Jobs3.Outbox;
        manualClock.set(t0 + 86_400_000);
        yield* seedBank('pre-resume').pipe(Effect.provideService(Clock.Clock, manualClock.clock));

        manualClock.set(t0);
        yield* Jobs.saveJob(db, baseJob('j-pre-resume', new Date(t0)));
        yield* Fits.saveFit(db, RateJob.blankFit(org, 'j-pre-resume', new Date(t0)));
        yield* outbox
          .enqueue(
            db,
            RateJob.rateJobs,
            { jobId: 'j-pre-resume', asked: true },
            { id: 'jobs/rate:pre:resume', organizationId: org },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));

        manualClock.set(t0 + 1);
        const worker = yield* Effect.forkScoped(
          runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock)),
        );
        yield* Deferred.await(entered);
        yield* Fiber.interrupt(worker);

        manualClock.set(t0 + JobAlerts.ratingStoppedAfter + 2);
        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
        expect(calls).toBe(2);
        expect(yield* Fits.findFit(db, org, 'j-pre-resume')).toMatchObject({
          state: 'rated',
          score: 8,
          summary: 'Recovered pre-upgrade manual rating.',
        });
        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(0);
      }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), modelLayer))),
    ),
  );
});

test('superseded pre-upgrade rateJobServer job makes zero calls against active or completed replacement', () => {
  const t0 = Date.UTC(2026, 11, 12, 22, 15, 0);
  const manualClock = makeManualClock(t0);
  const baseModel = Model3.fakeModel();
  baseModel.answer(
    fitJson(9, 'Replacement active Rust rating.'),
    fitJson(10, 'Replacement completed Rust rating.'),
  );
  let calls = 0;
  const modelLayer = Layer.effect(
    Model2.Model,
    Effect.gen(function* () {
      const inner = yield* Model2.Model;
      return {
        ...inner,
        ask: (req) => {
          calls++;
          return inner.ask(req);
        },
      };
    }),
  ).pipe(Layer.provide(baseModel.layer));

  const runOne = JobRunnerServer.runDueJobs<JobServicesOf<[typeof RateJob.rateJobs]>>(
    [RateJob.rateJobs],
    1,
  );

  return Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const outbox = yield* Jobs3.Outbox;
      manualClock.set(t0 + 86_400_000);
      yield* seedBank('pre-super').pipe(Effect.provideService(Clock.Clock, manualClock.clock));

      // Subcase A: pre-upgrade job wakes after replacement `rateJobServer` is active ('rating')
      manualClock.set(t0);
      const jobA = yield* Jobs.saveJob(db, baseJob('j-pre-super-active', new Date(t0)));
      yield* Fits.saveFit(db, RateJob.blankFit(org, 'j-pre-super-active', new Date(t0)));
      yield* outbox
        .enqueue(
          db,
          RateJob.rateJobs,
          { jobId: 'j-pre-super-active', asked: true },
          { id: 'jobs/rate:pre:super-a', organizationId: org },
        )
        .pipe(Effect.provideService(Clock.Clock, manualClock.clock));

      const afterExpiry = t0 + JobAlerts.ratingStoppedAfter + 1;
      manualClock.set(afterExpiry);
      yield* Jobs.saveJob(db, { ...jobA, posting: 'Build queues in Rust.' });
      yield* act(rateJobServer, { id: 'j-pre-super-active', at: nextAt() }).pipe(
        Effect.provideService(Clock.Clock, manualClock.clock),
      );
      const replacementA = yield* Fits.findFit(db, org, 'j-pre-super-active');

      expect(yield* runOne.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(calls).toBe(0);
      expect(yield* Fits.findFit(db, org, 'j-pre-super-active')).toMatchObject({
        state: 'rating',
        requestedAt: replacementA?.requestedAt,
      });

      expect(yield* runOne.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(calls).toBe(1);
      expect(yield* Fits.findFit(db, org, 'j-pre-super-active')).toMatchObject({
        state: 'rated',
        score: 9,
        summary: 'Replacement active Rust rating.',
      });

      // Subcase B: pre-upgrade job retry runs after replacement already finished ('rated')
      const tB = t0 + 1_000_000;
      manualClock.set(tB);
      const jobB = yield* Jobs.saveJob(db, baseJob('j-pre-super-done', new Date(tB)));
      yield* Fits.saveFit(db, RateJob.blankFit(org, 'j-pre-super-done', new Date(tB)));
      yield* outbox
        .enqueue(
          db,
          RateJob.rateJobs,
          { jobId: 'j-pre-super-done', asked: true },
          { id: 'jobs/rate:pre:super-b', organizationId: org, delay: '10 minutes' },
        )
        .pipe(Effect.provideService(Clock.Clock, manualClock.clock));

      manualClock.set(tB + JobAlerts.ratingStoppedAfter + 1);
      yield* Jobs.saveJob(db, { ...jobB, posting: 'Build queues in Rust.' });
      yield* act(rateJobServer, { id: 'j-pre-super-done', at: nextAt() }).pipe(
        Effect.provideService(Clock.Clock, manualClock.clock),
      );
      expect(yield* runOne.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(calls).toBe(2);

      manualClock.set(tB + 600_001);
      expect(yield* runOne.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(calls).toBe(2);
      expect(yield* Fits.findFit(db, org, 'j-pre-super-done')).toMatchObject({
        state: 'rated',
        score: 10,
        summary: 'Replacement completed Rust rating.',
      });
      expect(yield* runOne.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(0);
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), modelLayer))),
  );
});
