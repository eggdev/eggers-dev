import { expect, test } from 'bun:test';

import * as Define from '@repo/sync/contract/define';
import { job as declareJob } from '@repo/sync/contract/job';
import * as Jobs from '@repo/sync/repo/jobs';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as EventLog from '@repo/sync/service/event-log';
import * as Jobs2 from '@repo/sync/service/jobs';
import type { Job, JobSchedule, RunnableJob } from '@repo/sync/service/jobs';
import * as Wake2 from '@repo/sync/service/wake';
import * as Database3 from '@repo/sync/testing/database';
import { jobsNamed } from '@repo/sync/testing/jobs';
import { Duration, Effect, Fiber, Layer, Stream } from 'effect';
import { TestClock } from 'effect/testing';

/**
 * The job runner of a Durable Object: its alarm runs `run`, and arms the
 * next alarm at `nextAt`. The clock is a `TestClock`, so the times are exact.
 */

const minute = Duration.toMillis(Duration.minutes(1));
const hour = 60 * minute;

let runs: string[] = [];
const tickDeclaration = declareJob('test/tick', { payload: { id: 'string' } });
const tick = Jobs2.defineJob(tickDeclaration, ({ id }) =>
  Effect.sync(() => {
    runs.push(id);
  }),
);
const contract = Define.defineContract('test', { records: [], commands: [], loads: [], jobs: [] });
const broken = Jobs2.defineJob(declareJob('test/broken', { payload: {} }), () =>
  Effect.fail(new Error('The vendor is down.')),
);
const dying = Jobs2.defineJob(declareJob('test/dying', { payload: {} }), () =>
  Effect.die(new Error('A broken rule.')),
);
const slow = Jobs2.defineJob(declareJob('test/slow', { payload: { id: 'string' } }), ({ id }) =>
  Effect.andThen(
    Effect.sleep('6 minutes'),
    Effect.sync(() => {
      runs.push(id);
    }),
  ),
);
const hourly = Jobs2.defineSchedule('test/hourly', {
  every: '1 hour',
  job: tick,
  payload: { id: 'h' },
});

/** The alarm over a fresh database, at the time `start` of the test clock. */
function run<A, E>(
  program: Effect.Effect<A, E, JobRunnerServer.JobAlarm | Database2.Database | Jobs2.Outbox>,
  options: {
    readonly jobs?: ReadonlyArray<RunnableJob>;
    readonly schedules?: ReadonlyArray<JobSchedule>;
    readonly start?: number;
    readonly database?: Layer.Layer<Database2.Database | Wake2.Wake>;
  } = {},
) {
  runs = [];
  const services = Layer.mergeAll(
    EventLog.eventLog([contract], { rereadEvery: 'never' }),
    Jobs2.OutboxLive,
  ).pipe(Layer.provideMerge(options.database ?? Database3.DatabaseTest()));
  const alarm = JobRunnerServer.jobAlarm(options.jobs ?? [tick], options.schedules ?? [], [
    contract,
  ]);
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* TestClock.setTime(options.start ?? 10 * hour);
      return yield* program;
    }).pipe(Effect.provide(Layer.provideMerge(alarm, services)), Effect.provide(TestClock.layer())),
  );
}

/** Asks for a job with the ID `id`, due after `delay` milliseconds. */
const enqueue = <P>(job: Job<P>, payload: P, id: string, delay = 0) =>
  Effect.gen(function* () {
    const outbox = yield* Jobs2.Outbox;
    yield* outbox.enqueue(yield* Database2.Database, job, payload, {
      id,
      organizationId: null,
      delay: Duration.millis(delay),
    });
  });

/** Asks for a `test/tick` job, which records its ID when it runs. */
const enqueueTick = (id: string, delay = 0) => enqueue(tick, { id }, id, delay);

const alarm = Effect.gen(function* () {
  return yield* JobRunnerServer.JobAlarm;
});

test('nextAt is the run_at of a pending job, and nothing with no job and no schedule', async () => {
  const times = await run(
    Effect.gen(function* () {
      const { nextAt } = yield* alarm;
      const empty = yield* nextAt;
      yield* enqueueTick('later', 30 * minute);
      yield* enqueueTick('latest', 50 * minute);
      return { empty, next: yield* nextAt };
    }),
  );
  expect(times).toEqual({ empty: undefined, next: 10 * hour + 30 * minute });
});

test('nextAt is the locked_until of a running job, so a job of a stopped run is due again', async () => {
  const next = await run(
    Effect.gen(function* () {
      const { nextAt } = yield* alarm;
      yield* enqueueTick('claimed');
      const now = new Date(10 * hour);
      yield* Jobs.claimJobs(yield* Database2.Database, now, new Date(10 * hour + 5 * minute), 1);
      return yield* nextAt;
    }),
  );
  expect(next).toBe(10 * hour + 5 * minute);
});

test('nextAt is now for a schedule not asked for in this life, then the start of its next interval', async () => {
  const times = await run(
    Effect.gen(function* () {
      const { run: runAlarm, nextAt } = yield* alarm;
      const before = yield* nextAt;
      yield* runAlarm;
      const after = yield* nextAt;
      yield* enqueueTick('soon', 10 * minute);
      return { before, after, withJob: yield* nextAt };
    }),
    { schedules: [hourly], start: 10 * hour + 30 * minute },
  );
  expect(times).toEqual({
    before: 10 * hour + 30 * minute,
    after: 11 * hour,
    withJob: 10 * hour + 40 * minute,
  });
  expect(runs).toEqual(['h']);
});

test('a freshly created jobAlarm seeds already-run schedules from sync_jobs instead of waking immediately', async () => {
  const start = 10 * hour + 30 * minute;
  const services = Layer.mergeAll(
    EventLog.eventLog([contract], { rereadEvery: 'never' }),
    Jobs2.OutboxLive,
  ).pipe(Layer.provideMerge(Database3.DatabaseTest()));
  const alarmLayer = JobRunnerServer.jobAlarm([tick], [hourly], [contract]);

  const nextAfterRestart = await Effect.runPromise(
    Effect.gen(function* () {
      yield* TestClock.setTime(start);
      yield* Effect.gen(function* () {
        const { run: runAlarm } = yield* alarm;
        yield* runAlarm;
      }).pipe(Effect.provide(alarmLayer));
      return yield* Effect.gen(function* () {
        const { nextAt } = yield* alarm;
        return yield* nextAt;
      }).pipe(Effect.provide(alarmLayer));
    }).pipe(Effect.provide(services), Effect.provide(TestClock.layer())),
  );
  expect(nextAfterRestart).toBe(11 * hour);
});

test('run asks for the job of the interval once, and runs every due job', async () => {
  const result = await run(
    Effect.gen(function* () {
      const { run: runAlarm, nextAt } = yield* alarm;
      for (let index = 0; index < 25; index += 1) {
        yield* enqueueTick(`j${index}`);
      }
      yield* enqueueTick('later', 20 * minute);
      yield* runAlarm;
      yield* runAlarm;
      const db: SqlDatabase = yield* Database2.Database;
      const ticks = yield* jobsNamed(db, 'test/tick');
      return {
        pending: ticks.filter((job) => job.status === 'pending').map((job) => job.id),
        next: yield* nextAt,
      };
    }),
    { schedules: [hourly] },
  );
  expect(runs).toHaveLength(26);
  expect(runs.filter((id) => id === 'h')).toHaveLength(1);
  expect(result).toEqual({ pending: ['later'], next: 10 * hour + 20 * minute });
});

test('run never fails: a failed job and a dying job wait for their retry', async () => {
  const next = await run(
    Effect.gen(function* () {
      const { run: runAlarm, nextAt } = yield* alarm;
      yield* enqueue(broken, {}, 'b');
      yield* enqueue(dying, {}, 'd');
      yield* enqueueTick('t');
      yield* runAlarm;
      return yield* nextAt;
    }),
    { jobs: [tick, broken, dying] },
  );
  expect(runs).toEqual(['t']);
  // The first retry waits one second.
  expect(next).toBe(10 * hour + 1000);
});

test('run never fails when the database does not answer, and the next alarm waits a minute', async () => {
  // Every call on this database throws.
  const down = Layer.merge(
    Layer.succeed(Database2.Database)(
      new Proxy({} as SqlDatabase, {
        get: () => () => {
          throw new Error('The database is down.');
        },
      }),
    ),
    Layer.succeed(Wake2.Wake)({
      send: () => Effect.void,
      sendOnCommit: () => Effect.void,
      signals: Stream.never,
    }),
  );
  const next = await run(
    Effect.gen(function* () {
      const { run: runAlarm, nextAt } = yield* alarm;
      yield* runAlarm;
      return yield* nextAt;
    }),
    { schedules: [hourly], database: down },
  );
  // The schedule was never asked for, but a run that failed holds the alarm off for a minute.
  expect(next).toBe(10 * hour + minute);
  const later = await run(
    Effect.gen(function* () {
      const { nextAt } = yield* alarm;
      return yield* nextAt;
    }),
    { database: down },
  );
  expect(later).toBe(10 * hour + minute);
});

test('run stops claiming jobs after 10 minutes, and nextAt is now for the job left', async () => {
  const result = await run(
    Effect.gen(function* () {
      const { run: runAlarm, nextAt } = yield* alarm;
      yield* enqueue(slow, { id: 's1' }, 's1');
      yield* enqueue(slow, { id: 's2' }, 's2');
      yield* enqueue(slow, { id: 's3' }, 's3');
      const running = yield* Effect.forkChild(runAlarm);
      for (let step = 0; step < 3; step += 1) {
        yield* TestClock.adjust('6 minutes');
      }
      yield* Fiber.join(running);
      return { next: yield* nextAt, now: 10 * hour + 18 * minute };
    }),
    { jobs: [slow] },
  );
  expect(runs).toEqual(['s1', 's2']);
  expect(result.next).toBe(result.now);
});

test('a job that a contract declares and the alarm does not list stops it at its start', async () => {
  const declared = Define.defineContract('test', {
    records: [],
    commands: [],
    loads: [],
    jobs: [tickDeclaration],
  });
  const exit = await Effect.runPromiseExit(
    Effect.scoped(Layer.build(JobRunnerServer.jobAlarm<never>([], [], [declared]))).pipe(
      Effect.provide(EventLog.eventLog([declared], { rereadEvery: 'never' })),
      Effect.provide(Database3.DatabaseTest()),
    ),
  );
  expect(exit._tag).toBe('Failure');
});
