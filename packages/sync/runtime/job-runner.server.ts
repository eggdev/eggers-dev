import type { Contract } from '@repo/sync/contract/define';
import * as Manifest from '@repo/sync/contract/manifest';
import * as Jobs from '@repo/sync/repo/jobs';
import type { JobRow } from '@repo/sync/repo/jobs';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobContext, JobSchedule, RunnableJob } from '@repo/sync/service/jobs';
import { Cause, Clock, Context, Duration, Effect, Layer } from 'effect';

/** A job runs at most this many times. Then it stays `failed` for a person to read. */
const maxAttempts = 5;
/** How long a claimed job stays locked. A server that stops frees its jobs after this. */
const lockFor = Duration.minutes(5);
/** The longest wait between two attempts. */
const longestWait = Duration.minutes(5);

/** The wait before the next attempt: 1 s, 2 s, 4 s, and so on, up to five minutes. */
export function retryWait(attempts: number) {
  return Math.min(1000 * 2 ** attempts, Duration.toMillis(longestWait));
}

function contextOf(job: JobRow, log: EventLog2.EventLog['Service']): JobContext {
  return {
    jobId: job.id,
    organizationId: job.organizationId,
    attempt: job.attempts,
    createdAt: job.createdAt,
    commit: (write) =>
      job.organizationId === null
        ? Effect.die(new Error(`The job ${job.id} has no organization, so it cannot commit.`))
        : log.commit(job.organizationId, `job:${job.id}`, write),
  };
}

/**
 * Claims the due jobs and runs each one. A success marks it done. A failure
 * records the error and asks for the job again later, or marks it `failed`
 * after the last attempt. A job claimed past its last attempt, because each
 * run stopped before it could fail, is marked `failed` and does not run.
 * Returns how many jobs it claimed.
 */
export function runDueJobs<R>(jobs: ReadonlyArray<RunnableJob<R>>, limit = 20) {
  const byName = new Map(jobs.map((job) => [job.name, job]));
  return Effect.gen(function* () {
    const db = yield* Database2.Database;
    const log = yield* EventLog2.EventLog;
    const now = yield* Clock.currentTimeMillis;
    const claimed = yield* Jobs.claimJobs(
      db,
      new Date(now),
      new Date(now + Duration.toMillis(lockFor)),
      limit,
    );
    for (const row of claimed) {
      if (row.attempts > maxAttempts) {
        yield* Jobs.failJob(
          db,
          row,
          `The job stopped its run ${maxAttempts} times before it could finish or fail.`,
          null,
          new Date(now),
        );
        continue;
      }
      const job = byName.get(row.name);
      const outcome = job
        ? yield* job.execute(row.payload, contextOf(row, log)).pipe(Effect.exit)
        : undefined;
      const at = yield* Clock.currentTimeMillis;
      if (outcome?._tag === 'Success') {
        yield* Jobs.finishJob(db, row.id, new Date(at));
      } else {
        const error = outcome
          ? Cause.pretty(outcome.cause)
          : `This server has no job named ${row.name}.`;
        const last = row.attempts >= maxAttempts;
        yield* Jobs.failJob(
          db,
          row,
          error,
          last ? null : new Date(at + retryWait(row.attempts - 1)),
          new Date(at),
        );
      }
    }
    return claimed.length;
  });
}

/** Asks for each scheduled job of the current interval. Each interval has one job ID. */
export function askForScheduledJobs<R>(schedules: ReadonlyArray<JobSchedule<R>>) {
  return Effect.gen(function* () {
    const db = yield* Database2.Database;
    const now = yield* Clock.currentTimeMillis;
    for (const schedule of schedules) {
      const slot = Math.floor(now / Duration.toMillis(schedule.every));
      yield* Jobs.insertJob(
        db,
        {
          id: `schedule:${schedule.name}:${slot}`,
          organizationId: null,
          name: schedule.job.name,
          payload: schedule.payload,
          runAt: new Date(now),
        },
        new Date(now),
      );
    }
  });
}

/** The jobs of a server app and of its schedules, after a check that each declared job runs. */
function runnableJobs<R>(
  jobs: ReadonlyArray<RunnableJob<R>>,
  schedules: ReadonlyArray<JobSchedule<R>>,
  contracts: ReadonlyArray<Contract>,
) {
  const all = [...jobs, ...schedules.map((schedule) => schedule.job)];
  const runnable = new Set(all.map((job) => job.name));
  const unrun = Manifest.manifestOf(contracts).jobs.filter(
    (declared) => !runnable.has(declared.name),
  );
  // A declared job with no runner would fail each attempt with "no job
  // named". The runner stops at its start instead.
  const check = unrun.length
    ? Effect.die(
        new Error(
          `The server app passes no job runner for: ${unrun.map((declared) => declared.name).join(', ')}. Add the jobs of each contract to the \`jobs\` list of the server app.`,
        ),
      )
    : Effect.void;
  return { all, check };
}

/**
 * The job runner of a server app. At each tick it asks for the scheduled jobs
 * and runs the due ones. A tick that fails is logged, and the next tick runs.
 * `jobs` lists every job; the jobs of `schedules` are added to it. `contracts`
 * lists each contract that the app serves. A job that a contract declares and
 * no runner lists stops the runner at its start.
 */
export function JobRunner<R>(
  jobs: ReadonlyArray<RunnableJob<R>>,
  schedules: ReadonlyArray<JobSchedule<R>>,
  contracts: ReadonlyArray<Contract>,
  tick: Duration.Input = '500 millis',
) {
  const { all, check } = runnableJobs(jobs, schedules, contracts);
  const running = askForScheduledJobs(schedules).pipe(
    Effect.andThen(runDueJobs(all)),
    Effect.catchCause((cause) => Effect.logError('A job runner tick failed', cause)),
    Effect.andThen(Effect.sleep(tick)),
    Effect.forever,
    Effect.forkScoped,
  );
  return Layer.effectDiscard(Effect.andThen(check, running));
}

/** One alarm run stops claiming jobs after this long, since one alarm has 15 minutes. */
const alarmRunFor = Duration.minutes(10);

/** When `nextAt` cannot read the database, the alarm tries again after this long. */
const alarmRetry = Duration.minutes(1);

/**
 * The job runner of a Durable Object, which the alarm of the object drives.
 * A pending timer keeps the object awake, so it has no tick. The object
 * runs `run` in its `alarm`. It arms the alarm at `nextAt` in its
 * constructor, after each commit, and at the end of each alarm.
 */
export class JobAlarm extends Context.Service<
  JobAlarm,
  {
    /**
     * Asks for the scheduled jobs of the current interval, then runs the due
     * jobs until none is due or 10 minutes passed. A job that is still due
     * makes `nextAt` now, so the next alarm goes on with it. It never fails: a
     * failure is logged, and `nextAt` arms the next alarm.
     */
    readonly run: Effect.Effect<void>;
    /**
     * The time of the next alarm, in Unix milliseconds: the earliest of the
     * `run_at` of a pending job, the `locked_until` of a running one, and
     * the start of the next interval of each schedule. A schedule that this
     * life of the object has not asked for yet is due now, so an interval
     * that began while the object slept still runs. It never fails: when the
     * database does not answer, it gives a minute from now.
     */
    readonly nextAt: Effect.Effect<number | undefined>;
  }
>()('sync/JobAlarm') {}

/**
 * The `JobAlarm` of a server app. `jobs`, `schedules` and `contracts` are
 * those of `JobRunner`, and a job that a contract declares and no runner
 * lists stops it at its start too.
 */
export function jobAlarm<R>(
  jobs: ReadonlyArray<RunnableJob<R>>,
  schedules: ReadonlyArray<JobSchedule<R>>,
  contracts: ReadonlyArray<Contract>,
) {
  const { all, check } = runnableJobs(jobs, schedules, contracts);
  return Layer.effect(JobAlarm)(
    Effect.gen(function* () {
      yield* check;
      const services = yield* Effect.context<Database2.Database | EventLog2.EventLog | R>();
      const db = yield* Database2.Database;
      // The interval of each schedule that this life of the object asked for.
      const asked = new Map<string, number>();
      let seeded = false;
      // After a run that failed, the next alarm waits a minute, so a fault
      // that stays does not wake the object again at once, forever.
      let notBefore = 0;
      const slotOf = (schedule: JobSchedule<R>, now: number) =>
        Math.floor(now / Duration.toMillis(schedule.every));
      const run = Effect.gen(function* () {
        const start = yield* Clock.currentTimeMillis;
        yield* askForScheduledJobs(schedules);
        for (const schedule of schedules) {
          asked.set(schedule.name, slotOf(schedule, start));
        }
        // One job a claim, so the run stops close to its limit.
        while ((yield* runDueJobs(all, 1)) > 0) {
          const now = yield* Clock.currentTimeMillis;
          if (now - start >= Duration.toMillis(alarmRunFor)) {
            break;
          }
        }
      }).pipe(
        Effect.provideContext(services),
        Effect.tap(() =>
          Effect.sync(() => {
            notBefore = 0;
          }),
        ),
        Effect.catchCause((cause) =>
          Effect.gen(function* () {
            notBefore = (yield* Clock.currentTimeMillis) + Duration.toMillis(alarmRetry);
            yield* Effect.logError('A job alarm failed', cause);
          }),
        ),
      );
      const nextAt = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        if (!seeded && schedules.length > 0) {
          const slotIds = schedules.map((schedule) => [schedule, slotOf(schedule, now)] as const);
          const ids = slotIds.map(([schedule, slot]) => `schedule:${schedule.name}:${slot}`);
          const existing = yield* Effect.suspend(() =>
            db.unsafe<{ readonly id: string }>(
              'SELECT id FROM sync_jobs WHERE id IN (SELECT value FROM json_each(?))',
              [JSON.stringify(ids)],
            ),
          ).pipe(
            Effect.catchCause((cause) =>
              Effect.as(
                Effect.logError('The job alarm could not read its schedule state', cause),
                null,
              ),
            ),
          );
          if (existing === null) {
            return now + Duration.toMillis(alarmRetry);
          }
          const found = new Set(existing.map((row) => row.id));
          for (const [schedule, slot] of slotIds) {
            if (found.has(`schedule:${schedule.name}:${slot}`)) {
              asked.set(schedule.name, slot);
            }
          }
          seeded = true;
        }
        const job = yield* Effect.suspend(() => Jobs.nextJobAt(db)).pipe(
          Effect.map((at) => at?.getTime()),
          Effect.catchCause((cause) =>
            Effect.as(
              Effect.logError('The job alarm could not read its next job', cause),
              now + Duration.toMillis(alarmRetry),
            ),
          ),
        );
        const slots = schedules.map((schedule) => {
          const slot = slotOf(schedule, now);
          return asked.get(schedule.name) === slot
            ? (slot + 1) * Duration.toMillis(schedule.every)
            : now;
        });
        const times = [...slots, ...(job === undefined ? [] : [job])];
        // A job that is due already gives now.
        return times.length > 0 ? Math.max(now, notBefore, Math.min(...times)) : undefined;
      });
      return JobAlarm.of({ run, nextAt });
    }),
  );
}
