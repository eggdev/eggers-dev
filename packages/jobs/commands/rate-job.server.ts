import { rateJob } from '@repo/jobs/contract/jobs';
import { blankFit, rateJobs } from '@repo/jobs/jobs/rate-job';
import { findFit, fitChange, saveFit } from '@repo/jobs/repo/fits';
import { findJob } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Outbox } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/** A rating that has run this long has stopped, and a new one may start. */
const stoppedAfter = 5 * 60 * 1000;

/**
 * Marks the rating of a job as running, and asks for it after this
 * transaction commits. The model call runs in the job, never here. A rating
 * that runs already is not started twice. The last result stays while the
 * new rating runs.
 */
export const rateJobServer = serverChange(rateJob, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      if (!(yield* findJob(db, organizationId, input.id))) {
        return yield* refuse('not-found', 'This job is not in your list.');
      }
      const now = yield* Clock.currentTimeMillis;
      const current = yield* findFit(db, organizationId, input.id);
      if (current?.state === 'rating' && now - current.requestedAt.getTime() < stoppedAfter) {
        return [];
      }
      const at = new Date(now);
      const row = current
        ? { ...current, state: 'rating', problem: '', requestedAt: at }
        : blankFit(organizationId, input.id, at);
      const outbox = yield* Outbox;
      yield* outbox.enqueue(
        db,
        rateJobs,
        { jobId: input.id, asked: true },
        { id: `jobs/rate:${organizationId}:${input.id}:${input.at}`, organizationId },
      );
      return [fitChange(yield* saveFit(db, row))];
    }),
});
