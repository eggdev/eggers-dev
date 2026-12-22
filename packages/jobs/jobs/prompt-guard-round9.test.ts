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
import * as TrimLog from '@repo/sync/jobs/trim-log';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import * as Jobs3 from '@repo/sync/service/jobs';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import * as SystemWrite from '@repo/sync/service/system-write';
import { Clock, ConfigProvider, Deferred, Effect, Fiber, Layer } from 'effect';

const org = Actor.testActor.organizationId;
let seq = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 12, 23, 0, seq++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `round9:${seq++}`, (tx) =>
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

function trimAllBeforeTail() {
  const future = makeManualClock(Date.now() + 2 * 86_400_000);
  return TrimLog.trimLogJob
    .execute(
      {},
      {
        jobId: 'sync/trim-log:round9',
        organizationId: null,
        attempt: 1,
        commit: () => Effect.die('trim'),
      },
    )
    .pipe(
      Effect.provide(
        ConfigProvider.layer(ConfigProvider.fromEnv({ env: { SYNC_LOG_KEEP_DAYS: '1' } })),
      ),
      Effect.provideService(Clock.Clock, future.clock),
    );
}

function enqueuePreUpgradeRate(jobId: string, fitAtMs: number, enqueueAtMs: number, key: string) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    const outbox = yield* Jobs3.Outbox;
    const manualClock = makeManualClock(fitAtMs);
    yield* log.commit(org, key, (tx) =>
      Effect.gen(function* () {
        const saved = yield* Fits.saveFit(tx, RateJob.blankFit(org, jobId, new Date(fitAtMs)));
        manualClock.set(enqueueAtMs);
        yield* outbox
          .enqueue(
            tx,
            RateJob.rateJobs,
            { jobId, asked: true },
            { id: `jobs/rate:legacy:${key}`, organizationId: org },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        return [Fits.fitChange(saved)];
      }),
    );
  });
}

test('pre-upgrade rateJobServer with >5,000 ms fit-to-enqueue lag runs both live and after trimLog', () => {
  const t0 = Date.UTC(2026, 11, 12, 23, 5, 0);
  const manualClock = makeManualClock(t0);
  const baseModel = Model3.fakeModel();
  baseModel.answer(
    fitJson(8, 'Delayed pre-upgrade rating.'),
    fitJson(9, 'Trimmed pre-upgrade rating.'),
  );
  const runRate = JobRunnerServer.runDueJobs<JobServicesOf<[typeof RateJob.rateJobs]>>(
    [RateJob.rateJobs],
    1,
  );

  return Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const log = yield* EventLog2.EventLog;
      manualClock.set(t0 + 86_400_000);
      yield* seedBank('lag').pipe(Effect.provideService(Clock.Clock, manualClock.clock));

      // Live commit with 5,101 ms gap between fit.requestedAt and outbox.createdAt
      manualClock.set(t0);
      yield* Jobs.saveJob(db, baseJob('j-lag-live', new Date(t0)));
      yield* enqueuePreUpgradeRate('j-lag-live', t0, t0 + 5101, 'client:lag-live');
      manualClock.set(t0 + 5102);
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(1);
      expect(yield* Fits.findFit(db, org, 'j-lag-live')).toMatchObject({
        state: 'rated',
        score: 8,
        summary: 'Delayed pre-upgrade rating.',
      });

      // Same transaction with 60,000 ms lag after trimLog moved its sync event to sync_transactions
      const t1 = t0 + 20_000;
      manualClock.set(t1);
      yield* Jobs.saveJob(db, baseJob('j-lag-trimmed', new Date(t1)));
      yield* enqueuePreUpgradeRate('j-lag-trimmed', t1, t1 + 60_000, 'client:lag-trimmed');
      yield* log.commit(org, 'client:tail-head', (tx) =>
        Effect.gen(function* () {
          const tail = yield* Jobs.saveJob(tx, baseJob('j-lag-tail', new Date(t1)));
          return [Jobs.jobChange(tail)];
        }),
      );
      yield* trimAllBeforeTail();

      manualClock.set(t1 + 60_001);
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(2);
      expect(yield* Fits.findFit(db, org, 'j-lag-trimmed')).toMatchObject({
        state: 'rated',
        score: 9,
        summary: 'Trimmed pre-upgrade rating.',
      });
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(0);
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), baseModel.layer))),
  );
});

test('legacy manual enqueue without saveFit does not hijack active automatic rating (live or trimmed)', () => {
  const t0 = Date.UTC(2026, 11, 12, 23, 10, 0);
  const manualClock = makeManualClock(t0);
  const entered = Deferred.makeUnsafe<boolean>();
  const hold = Deferred.makeUnsafe<boolean>();
  let calls = 0;
  const baseModel = Model3.fakeModel();
  const modelLayer = Layer.effect(
    Model2.Model,
    Effect.gen(function* () {
      const inner = yield* Model2.Model;
      return {
        ...inner,
        ask: (req) =>
          Effect.gen(function* () {
            calls++;
            yield* Deferred.succeed(entered, true);
            return yield* Deferred.await(hold).pipe(Effect.andThen(() => inner.ask(req)));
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
        const log = yield* EventLog2.EventLog;
        const outbox = yield* Jobs3.Outbox;
        manualClock.set(t0 + 86_400_000);
        yield* seedBank('auto-guard').pipe(Effect.provideService(Clock.Clock, manualClock.clock));

        // Start an automatic rating so `system:jobs/fit:...:start` owns the active fit row, then trim its event
        manualClock.set(t0);
        yield* Jobs.saveJob(db, baseJob('j-auto-active', new Date(t0)));
        yield* outbox
          .enqueue(
            db,
            RateJob.rateJobs,
            { jobId: 'j-auto-active', asked: false },
            { id: 'jobs/rate:auto:active', organizationId: org },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        const worker = yield* Effect.forkScoped(
          runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock)),
        );
        yield* Deferred.await(entered);
        yield* Fiber.interrupt(worker);

        // First probe while `:start` is still live in sync_events (100 ms after auto start)
        manualClock.set(t0 + 100);
        yield* outbox
          .enqueue(
            db,
            RateJob.rateJobs,
            { jobId: 'j-auto-active', asked: true },
            { id: 'jobs/rate:legacy:live-auto', organizationId: org },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        manualClock.set(t0 + 101);
        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
        expect(calls).toBe(1);
        expect(yield* Fits.findFit(db, org, 'j-auto-active')).toMatchObject({
          state: 'rating',
          requestedAt: new Date(t0),
        });

        // Move `:start` into `sync_transactions` via trimLogJob, then probe again (200 ms after auto start)
        yield* log.commit(org, 'client:auto-tail', (tx) =>
          Effect.gen(function* () {
            const tail = yield* Jobs.saveJob(tx, baseJob('j-auto-tail', new Date(t0)));
            return [Jobs.jobChange(tail)];
          }),
        );
        yield* trimAllBeforeTail();
        expect(
          yield* SystemWrite.findSystemCommit(org, 'jobs/fit:jobs/rate:auto:active:start'),
        ).toEqual({
          committed: true,
          changes: [],
        });

        manualClock.set(t0 + 200);
        yield* outbox
          .enqueue(
            db,
            RateJob.rateJobs,
            { jobId: 'j-auto-active', asked: true },
            { id: 'jobs/rate:legacy:trimmed-auto', organizationId: org },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        manualClock.set(t0 + 201);
        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
        expect(calls).toBe(1);
        expect(yield* Fits.findFit(db, org, 'j-auto-active')).toMatchObject({
          state: 'rating',
          requestedAt: new Date(t0),
        });
        manualClock.set(t0 + 5000);
        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(0);
      }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), modelLayer))),
    ),
  );
});

test('delayed 5,101 ms pre-upgrade rateJobServer superseded after 5 minutes makes zero calls', () => {
  const t0 = Date.UTC(2026, 11, 12, 23, 15, 0);
  const manualClock = makeManualClock(t0);
  const baseModel = Model3.fakeModel();
  baseModel.answer(fitJson(9, 'Replacement Rust rating.'));
  const runRate = JobRunnerServer.runDueJobs<JobServicesOf<[typeof RateJob.rateJobs]>>(
    [RateJob.rateJobs],
    1,
  );

  return Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      manualClock.set(t0 + 86_400_000);
      yield* seedBank('super-lag').pipe(Effect.provideService(Clock.Clock, manualClock.clock));

      manualClock.set(t0);
      const initialJob = yield* Jobs.saveJob(db, baseJob('j-lag-super', new Date(t0)));
      yield* enqueuePreUpgradeRate('j-lag-super', t0, t0 + 5101, 'client:lag-super');

      manualClock.set(t0 + 5101 + JobAlerts.ratingStoppedAfter + 1);
      yield* Jobs.saveJob(db, { ...initialJob, posting: 'Build queues in Rust.' });
      yield* act(rateJobServer, { id: 'j-lag-super', at: nextAt() }).pipe(
        Effect.provideService(Clock.Clock, manualClock.clock),
      );
      const replacement = yield* Fits.findFit(db, org, 'j-lag-super');

      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(0);
      expect(yield* Fits.findFit(db, org, 'j-lag-super')).toMatchObject({
        state: 'rating',
        requestedAt: replacement?.requestedAt,
      });

      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(1);
      expect(yield* Fits.findFit(db, org, 'j-lag-super')).toMatchObject({
        state: 'rated',
        score: 9,
        summary: 'Replacement Rust rating.',
      });
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(0);
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), baseModel.layer))),
  );
});
