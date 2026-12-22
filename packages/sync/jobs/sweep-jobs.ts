import { job } from '@repo/sync/contract/job';
import * as Jobs from '@repo/sync/repo/jobs';
import * as Database2 from '@repo/sync/service/database';
import * as Jobs2 from '@repo/sync/service/jobs';
import { Clock, Duration, Effect } from 'effect';

/** Done jobs stay this long, for a person to read, then this job deletes them. */
const keepDoneJobs = Duration.days(7);

/**
 * The declaration of the sweep job. The sync engine has no contract of its
 * own, so the job declares itself here, next to its code, not in a
 * `defineContract`.
 */
const sweepJobDeclaration = job('sync/sweep-jobs', { payload: {} });

/** Deletes done jobs older than seven days. Failed jobs stay. */
const sweepJobs = Jobs2.defineJob(sweepJobDeclaration, () =>
  Effect.gen(function* () {
    const db = yield* Database2.Database;
    const now = yield* Clock.currentTimeMillis;
    yield* Jobs.deleteDoneJobs(db, new Date(now - Duration.toMillis(keepDoneJobs)));
  }),
);

/** Sweeps the outbox once an hour. */
export const sweepJobsHourly = Jobs2.defineSchedule('sync/sweep-jobs', {
  every: '1 hour',
  job: sweepJobs,
  payload: {},
});
