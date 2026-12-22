import * as FitJobs from '@repo/jobs/contract/fit-jobs';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import * as DeepAttempts from '@repo/jobs/repo/deep-attempts';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Publication from '@repo/jobs/service/publication.server';
import * as JobsModule from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/**
 * Marks the rating of a job as running, and asks for it after this
 * transaction commits. The model call runs in the job, never here. A rating
 * that runs already is not started twice. The last result stays while the
 * new rating runs.
 */
export const rateJobServer = Publication.serverChange(FitJobs.rateJob, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      if (!(yield* Jobs.findJob(db, organizationId, input.id))) {
        return yield* refuse('not-found', 'This job is not in your list.');
      }
      const now = yield* Clock.currentTimeMillis;
      const current = yield* Fits.findFit(db, organizationId, input.id);
      if (
        current?.state === 'rating' &&
        now - current.requestedAt.getTime() < JobAlerts.ratingStoppedAfter
      ) {
        return [];
      }
      const at = new Date(now);
      const row = current
        ? { ...current, state: 'rating', problem: '', requestedAt: at, deepRequestedAt: at }
        : { ...RateJob.blankFit(organizationId, input.id, at), deepRequestedAt: at };
      const outbox = yield* JobsModule.Outbox;
      yield* outbox.enqueue(
        db,
        RateJob.rateJobs,
        { jobId: input.id, asked: true, requestedAt: at.toISOString(), mode: 'deep' },
        { id: `jobs/rate:${organizationId}:${input.id}:${input.at}`, organizationId },
      );
      yield* DeepAttempts.preserveLegacyDeepAttempt(db, current);
      return [Fits.fitChange(yield* Fits.saveFit(db, row))];
    }),
});
