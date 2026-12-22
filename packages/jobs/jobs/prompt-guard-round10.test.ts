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
const nextAt = () => new Date(Date.UTC(2026, 11, 13, 0, 0, seq++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `round10:${seq++}`, (tx) =>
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
        jobId: 'sync/trim-log:round10',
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

function runPrePRCommand(
  jobId: string,
  fitAtMs: number,
  enqueueAtMs: number,
  txKey: string,
  delay?: '1 minute',
) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    const outbox = yield* Jobs3.Outbox;
    const manualClock = makeManualClock(fitAtMs);
    yield* log.commit(org, txKey, (tx) =>
      Effect.gen(function* () {
        const current = yield* Fits.findFit(tx, org, jobId);
        const at = new Date(fitAtMs);
        const row = current
          ? { ...current, state: 'rating', problem: '', requestedAt: at }
          : RateJob.blankFit(org, jobId, at);
        const saved = yield* Fits.saveFit(tx, row);
        manualClock.set(enqueueAtMs);
        yield* outbox
          .enqueue(
            tx,
            RateJob.rateJobs,
            { jobId, asked: true },
            {
              id: `jobs/rate:hist:${txKey}`,
              organizationId: org,
              ...(delay ? { delay } : {}),
            },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        return [Fits.fitChange(saved)];
      }),
    );
  });
}

test('interrupted automatic rating recovers after trimLog when unreplaced and yields to replacement', () => {
  const t0 = Date.UTC(2026, 11, 13, 0, 5, 0);
  const manualClock = makeManualClock(t0);
  let onPause: Deferred.Deferred<boolean> | undefined = Deferred.makeUnsafe<boolean>();
  const hold = Deferred.makeUnsafe<boolean>();
  let calls = 0;
  const baseModel = Model3.fakeModel();
  baseModel.answer(
    fitJson(8, 'Trimmed auto retry recovered.'),
    fitJson(9, 'Replacement Rust match.'),
  );
  const modelLayer = Layer.effect(
    Model2.Model,
    Effect.gen(function* () {
      const inner = yield* Model2.Model;
      return {
        ...inner,
        ask: (req) =>
          Effect.gen(function* () {
            calls++;
            if (onPause) {
              const gate = onPause;
              onPause = undefined;
              yield* Deferred.succeed(gate, true);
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
        const log = yield* EventLog2.EventLog;
        const outbox = yield* Jobs3.Outbox;
        manualClock.set(t0 + 86_400_000);
        yield* seedBank('r10-auto').pipe(Effect.provideService(Clock.Clock, manualClock.clock));

        // Subcase A: interrupted automatic rating without replacement survives trimLog
        const enteredA = Deferred.makeUnsafe<boolean>();
        onPause = enteredA;
        manualClock.set(t0);
        yield* Jobs.saveJob(db, baseJob('j-trim-recover', new Date(t0)));
        yield* outbox
          .enqueue(
            db,
            RateJob.rateJobs,
            { jobId: 'j-trim-recover', asked: false },
            { id: 'jobs/rate:auto:r10a', organizationId: org },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        const workerA = yield* Effect.forkScoped(
          runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock)),
        );
        yield* Deferred.await(enteredA);
        yield* Fiber.interrupt(workerA);

        yield* log.commit(org, 'client:tail-a', (tx) =>
          Effect.gen(function* () {
            const tail = yield* Jobs.saveJob(tx, baseJob('j-trim-tail-a', new Date(t0)));
            return [Jobs.jobChange(tail)];
          }),
        );
        yield* trimAllBeforeTail();
        expect(
          yield* SystemWrite.findSystemCommit(org, 'jobs/fit:jobs/rate:auto:r10a:start'),
        ).toEqual({
          committed: true,
          changes: [],
        });

        manualClock.set(t0 + JobAlerts.ratingStoppedAfter + 1);
        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
        expect(calls).toBe(2);
        expect(yield* Fits.findFit(db, org, 'j-trim-recover')).toMatchObject({
          state: 'rated',
          score: 8,
          summary: 'Trimmed auto retry recovered.',
        });

        // Subcase B: interrupted automatic rating trimmed, then superseded by replacement rateJobServer
        const enteredB = Deferred.makeUnsafe<boolean>();
        onPause = enteredB;
        const tB = t0 + 1_000_000;
        manualClock.set(tB);
        const jobB = yield* Jobs.saveJob(db, baseJob('j-trim-replace', new Date(tB)));
        yield* outbox
          .enqueue(
            db,
            RateJob.rateJobs,
            { jobId: 'j-trim-replace', asked: false },
            { id: 'jobs/rate:auto:r10b', organizationId: org },
          )
          .pipe(Effect.provideService(Clock.Clock, manualClock.clock));
        const workerB = yield* Effect.forkScoped(
          runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock)),
        );
        yield* Deferred.await(enteredB);
        yield* Fiber.interrupt(workerB);

        manualClock.set(tB + JobAlerts.ratingStoppedAfter + 1);
        yield* Jobs.saveJob(db, { ...jobB, posting: 'Build queues in Rust.' });
        yield* act(rateJobServer, { id: 'j-trim-replace', at: nextAt() }).pipe(
          Effect.provideService(Clock.Clock, manualClock.clock),
        );
        const replacementB = yield* Fits.findFit(db, org, 'j-trim-replace');
        yield* trimAllBeforeTail();

        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
        expect(calls).toBe(3);
        expect(yield* Fits.findFit(db, org, 'j-trim-replace')).toMatchObject({
          state: 'rating',
          requestedAt: replacementB?.requestedAt,
        });

        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
        expect(calls).toBe(4);
        expect(yield* Fits.findFit(db, org, 'j-trim-replace')).toMatchObject({
          state: 'rated',
          score: 9,
          summary: 'Replacement Rust match.',
        });
        expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(0);
      }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), modelLayer))),
    ),
  );
});

test('delayed historical manual job yields to same-ms upgraded replacement and duplicate historical runs execute once', () => {
  const t0 = Date.UTC(2026, 11, 13, 0, 15, 0);
  const manualClock = makeManualClock(t0);
  const baseModel = Model3.fakeModel();
  baseModel.answer(
    fitJson(9, 'Upgraded same-ms replacement.'),
    fitJson(8, 'Second historical request.'),
    fitJson(10, 'Second historical first.'),
  );
  const runRate = JobRunnerServer.runDueJobs<JobServicesOf<[typeof RateJob.rateJobs]>>(
    [RateJob.rateJobs],
    1,
  );

  return Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      manualClock.set(t0 + 86_400_000);
      yield* seedBank('r10-same-ms').pipe(Effect.provideService(Clock.Clock, manualClock.clock));

      // Subcase A: historical command delays 300,010 ms, upgraded rateJobServer runs in exact same ms
      const sameMs = t0 + JobAlerts.ratingStoppedAfter + 10;
      manualClock.set(t0);
      const jobA = yield* Jobs.saveJob(db, baseJob('j-hist-vs-up', new Date(t0)));
      yield* runPrePRCommand('j-hist-vs-up', t0, sameMs, 'hist:vs-up');
      manualClock.set(sameMs);
      yield* Jobs.saveJob(db, { ...jobA, posting: 'Build queues in Rust.' });
      yield* act(rateJobServer, { id: 'j-hist-vs-up', at: nextAt() }).pipe(
        Effect.provideService(Clock.Clock, manualClock.clock),
      );
      const upFit = yield* Fits.findFit(db, org, 'j-hist-vs-up');

      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(0);
      expect(yield* Fits.findFit(db, org, 'j-hist-vs-up')).toMatchObject({
        state: 'rating',
        requestedAt: upFit?.requestedAt,
      });
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(1);
      expect(yield* Fits.findFit(db, org, 'j-hist-vs-up')).toMatchObject({
        state: 'rated',
        score: 9,
        summary: 'Upgraded same-ms replacement.',
      });

      // Subcase B: two historical commands sharing enqueue millisecond -> older skips, newer runs once
      const tB = t0 + 1_000_000;
      const sameMsB = tB + JobAlerts.ratingStoppedAfter + 10;
      manualClock.set(tB);
      yield* Jobs.saveJob(db, baseJob('j-two-hist', new Date(tB)));
      yield* runPrePRCommand('j-two-hist', tB, sameMsB, 'hist:first');
      yield* runPrePRCommand('j-two-hist', sameMsB, sameMsB, 'hist:second');

      manualClock.set(sameMsB + 1);
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(1);
      expect(yield* Fits.findFit(db, org, 'j-two-hist')).toMatchObject({ state: 'rating' });
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(2);
      expect(yield* Fits.findFit(db, org, 'j-two-hist')).toMatchObject({
        state: 'rated',
        score: 8,
        summary: 'Second historical request.',
      });

      // Subcase C: two historical commands sharing enqueue millisecond where newer finishes first
      const tC = t0 + 2_000_000;
      const sameMsC = tC + JobAlerts.ratingStoppedAfter + 10;
      manualClock.set(tC);
      yield* Jobs.saveJob(db, baseJob('j-two-hist-rev', new Date(tC)));
      yield* runPrePRCommand('j-two-hist-rev', tC, sameMsC, 'hist:rev-first', '1 minute');
      yield* runPrePRCommand('j-two-hist-rev', sameMsC, sameMsC, 'hist:rev-second');

      manualClock.set(sameMsC + 1);
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(3);
      manualClock.set(sameMsC + 120_000);
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(1);
      expect(baseModel.requests).toHaveLength(3);
      expect(yield* Fits.findFit(db, org, 'j-two-hist-rev')).toMatchObject({
        state: 'rated',
        score: 10,
        summary: 'Second historical first.',
      });
      expect(yield* runRate.pipe(Effect.provideService(Clock.Clock, manualClock.clock))).toBe(0);
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), baseModel.layer))),
  );
});
