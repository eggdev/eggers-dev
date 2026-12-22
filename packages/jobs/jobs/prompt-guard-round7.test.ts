import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import * as Actor from '@repo/identity/testing/actor';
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
const nextAt = () => new Date(Date.UTC(2026, 11, 12, 21, 0, seq++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `round7:${seq++}`, (tx) =>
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

function baseJob(
  id: string,
  now: Date,
  overrides?: Partial<Parameters<typeof Jobs.saveJob>[1]>,
): Parameters<typeof Jobs.saveJob>[1] {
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
    ...overrides,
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
    advance: (ms: number) => {
      nowMs += ms;
    },
  };
}

function runPreAckScenario(mode: 'rated-manual' | 'failed-auto') {
  const endedCommitted = Deferred.makeUnsafe<boolean>();
  const holdAfterEnd = Deferred.makeUnsafe<boolean>();
  let breakAfterEnd = true;
  const baseModel = Model3.fakeModel();
  baseModel.answer(
    mode === 'rated-manual'
      ? {
          json: {
            score: 8,
            recommendation: 'Apply',
            summary: 'Legacy manual success.',
            strengths: [],
            qualifications: [],
            duties: [],
            gaps: [],
            skills: [],
            technologies: [],
            promptAlerts: [],
          },
        }
      : { problem: 'busy' },
  );

  const baseLayer = Jobs2.JobsTest(Jobs2.fakeBoards(), baseModel.layer);
  const wrappedEventLog = Layer.effect(
    EventLog2.EventLog,
    Effect.gen(function* () {
      const inner = yield* EventLog2.EventLog;
      return {
        ...inner,
        commit: (orgId, txId, write) =>
          Effect.gen(function* () {
            const syncId = yield* inner.commit(orgId, txId, write);
            if (txId.endsWith(':end') && breakAfterEnd) {
              breakAfterEnd = false;
              yield* Deferred.succeed(endedCommitted, true);
              yield* Deferred.await(holdAfterEnd);
            }
            return syncId;
          }),
      };
    }),
  ).pipe(Layer.provide(baseLayer));

  const testLayer = Layer.merge(baseLayer, wrappedEventLog);
  const runRate = JobRunnerServer.runDueJobs<JobServicesOf<[typeof RateJob.rateJobs]>>(
    [RateJob.rateJobs],
    1,
  );
  const t0 = Date.UTC(2026, 11, 12, 21, 5, 0);
  const manualClock = makeManualClock(t0);

  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const outbox = yield* Jobs3.Outbox;
        const jobId = `j-${mode}`;
        manualClock.set(t0 + 86_400_000);
        yield* seedBank(mode).pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        manualClock.set(t0);
        yield* Jobs.saveJob(db, baseJob(jobId, new Date(t0)));
        if (mode === 'rated-manual') {
          yield* Fits.saveFit(db, RateJob.blankFit(org, jobId, new Date(t0)));
        }
        yield* outbox
          .enqueue(
            db,
            RateJob.rateJobs,
            { jobId, asked: mode === 'rated-manual' },
            { id: `jobs/rate:${mode}:1`, organizationId: org },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));

        const worker = yield* Effect.forkScoped(
          runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock)),
        );
        yield* Deferred.await(endedCommitted);
        yield* Fiber.interrupt(worker);

        const beforeRetry = yield* Fits.findFit(db, org, jobId);
        manualClock.set(t0 + JobAlerts.ratingStoppedAfter + 1);

        const claimedRetry = yield* runRate.pipe(
          Effect.provideService(Clock.Clock, manualClock.clock),
        );
        const afterRetry = yield* Fits.findFit(db, org, jobId);
        const remaining = yield* runRate.pipe(
          Effect.provideService(Clock.Clock, manualClock.clock),
        );
        return {
          requests: baseModel.requests.length,
          beforeRetry,
          claimedRetry,
          afterRetry,
          remaining,
        };
      }).pipe(Effect.provide(testLayer)),
    ),
  );
}

test('retry after :end commit and before outbox ack does not reopen completed or failed fits', () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const rated = yield* Effect.promise(() => runPreAckScenario('rated-manual'));
      expect(rated.requests).toBe(1);
      expect(rated.beforeRetry).toMatchObject({ state: 'rated', score: 8 });
      expect(rated.claimedRetry).toBe(1);
      expect(rated.afterRetry).toMatchObject({
        state: 'rated',
        score: 8,
        summary: 'Legacy manual success.',
      });
      expect(rated.remaining).toBe(0);

      const failed = yield* Effect.promise(() => runPreAckScenario('failed-auto'));
      expect(failed.requests).toBe(1);
      expect(failed.beforeRetry).toMatchObject({ state: 'failed', problem: 'busy' });
      expect(failed.claimedRetry).toBe(1);
      expect(failed.afterRetry).toMatchObject({ state: 'failed', problem: 'busy' });
      expect(failed.remaining).toBe(0);
    }),
  ));

test('automatic retry 1 ms after lease expiry resumes its own fit started 1,500 ms after lease start', () => {
  const entered = Deferred.makeUnsafe<boolean>();
  const hold = Deferred.makeUnsafe<boolean>();
  const t0 = Date.UTC(2026, 11, 12, 21, 10, 0);
  const manualClock = makeManualClock(t0);
  const baseModel = Model3.fakeModel();
  baseModel.answer({
    json: {
      score: 8,
      recommendation: 'Apply',
      summary: 'Recovered retry summary.',
      strengths: [],
      qualifications: [],
      duties: [],
      gaps: [],
      skills: [],
      technologies: [],
      promptAlerts: [],
    },
  });
  let calls = 0;
  let shiftedStart = false;
  const modelLayer = Layer.effect(
    Model2.Model,
    Effect.gen(function* () {
      const inner = yield* Model2.Model;
      return {
        ...inner,
        get connected() {
          if (!shiftedStart) {
            shiftedStart = true;
            manualClock.advance(1500);
          }
          return inner.connected;
        },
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
        yield* seedBank('298501').pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        manualClock.set(t0);
        yield* Jobs.saveJob(db, baseJob('j-auto-298501', new Date(t0)));
        yield* outbox
          .enqueue(
            db,
            RateJob.rateJobs,
            { jobId: 'j-auto-298501', asked: false },
            { id: 'jobs/rate:auto:298501', organizationId: org },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));

        const worker = yield* Effect.forkScoped(
          runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock)),
        );
        yield* Deferred.await(entered);
        yield* Fiber.interrupt(worker);

        const interruptedFit = yield* Fits.findFit(db, org, 'j-auto-298501');
        expect(interruptedFit).toMatchObject({
          state: 'rating',
          requestedAt: new Date(t0 + 1500),
        });

        manualClock.set(t0 + JobAlerts.ratingStoppedAfter + 1);
        const claimed = yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        expect(claimed).toBe(1);
        expect(calls).toBe(2);
        expect(yield* Fits.findFit(db, org, 'j-auto-298501')).toMatchObject({
          state: 'rated',
          score: 8,
          summary: 'Recovered retry summary.',
        });
        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(0);
      }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), modelLayer))),
    ),
  );
});
