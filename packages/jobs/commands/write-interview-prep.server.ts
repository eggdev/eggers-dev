import * as InterviewPrep from '@repo/jobs/contract/interview-prep';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as WriteInterviewPrep from '@repo/jobs/jobs/write-interview-prep';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Publication from '@repo/jobs/service/publication.server';
import { Effect } from 'effect';

/** Queues grounded interview prep generation for one job. */
export const writeInterviewPrepServer = Publication.serverChange(InterviewPrep.writeInterviewPrep, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const job = yield* Jobs.findJob(db, actor.organizationId, input.id);
      if (!job) {
        return yield* refuse('invalid-value', 'This job is not in your list.');
      }
      const fit = yield* Fits.findFit(db, actor.organizationId, input.id);
      if (PromptGuard.hasJobAlerts(job, fit) && input.allowFlagged !== true) {
        return yield* refuse(
          'invalid-value',
          'This listing has a prompt-injection alert. Review it first or allow prep explicitly.',
        );
      }
      return yield* WriteInterviewPrep.queueInterviewPrep(
        db,
        actor.organizationId,
        input.id,
        input.allowFlagged === true,
      );
    }),
});
