import { writeInterviewPrep } from '@repo/jobs/contract/interview-prep';
import { hasJobAlerts } from '@repo/jobs/contract/prompt-guard';
import { queueInterviewPrep } from '@repo/jobs/jobs/write-interview-prep';
import { findFit } from '@repo/jobs/repo/fits';
import { findJob } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Queues grounded interview prep generation for one job. */
export const writeInterviewPrepServer = serverChange(writeInterviewPrep, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const job = yield* findJob(db, actor.organizationId, input.id);
      if (!job) {
        return yield* refuse('invalid-value', 'This job is not in your list.');
      }
      const fit = yield* findFit(db, actor.organizationId, input.id);
      if (hasJobAlerts(job, fit) && input.allowFlagged !== true) {
        return yield* refuse(
          'invalid-value',
          'This listing has a prompt-injection alert. Review it first or allow prep explicitly.',
        );
      }
      return yield* queueInterviewPrep(
        db,
        actor.organizationId,
        input.id,
        input.allowFlagged === true,
      );
    }),
});
