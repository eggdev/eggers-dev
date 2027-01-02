import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as Resume from '@repo/jobs/contract/resume';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as Publication from '@repo/jobs/service/publication.server';
import { Effect } from 'effect';

export const writeResumeServer = Publication.serverChange(Resume.writeResume, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      if (input.id !== Resume.generalResumeId) {
        const job = yield* Jobs.findJob(db, actor.organizationId, input.id);
        if (!job) {
          return yield* refuse('not-found', 'This job is not in your list.');
        }
        const fit = yield* Fits.findFit(db, actor.organizationId, input.id);
        if (fit?.state !== 'rated') {
          return yield* refuse('invalid-value', 'Rate this job before writing a resume.');
        }
        if (PromptGuard.hasJobAlerts(job, fit) && input.allowFlagged !== true) {
          return yield* refuse(
            'invalid-value',
            'This listing has a prompt-injection alert. Review it first or choose “Write resume around it”.',
          );
        }
      }
      const current = yield* Resumes.findResume(db, actor.organizationId, input.id);
      if (current && Resumes.hasPendingLineEdit(current)) {
        return yield* refuse('invalid-value', 'Wait for the current edit to finish checking.');
      }
      return yield* WriteResume.queueResume(
        db,
        actor.organizationId,
        input.id,
        `resume:${actor.organizationId}:${input.id}:${input.at}`,
        false,
        input.allowFlagged === true,
      );
    }),
});
