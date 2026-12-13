import { generalResumeId, writeResume } from '@repo/jobs/contract/resume';
import { queueResume } from '@repo/jobs/jobs/write-resume';
import { findFit } from '@repo/jobs/repo/fits';
import { findJob } from '@repo/jobs/repo/jobs';
import { hasJobOrFitAlerts } from '@repo/jobs/service/prompt-guard';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

export const writeResumeServer = serverChange(writeResume, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      if (input.id !== generalResumeId) {
        const job = yield* findJob(db, actor.organizationId, input.id);
        if (!job) {
          return yield* refuse('not-found', 'This job is not in your list.');
        }
        const fit = yield* findFit(db, actor.organizationId, input.id);
        if (fit?.state !== 'rated') {
          return yield* refuse('invalid-value', 'Rate this job before writing a resume.');
        }
        if (hasJobOrFitAlerts(job, fit) && input.allowFlagged !== true) {
          return yield* refuse(
            'invalid-value',
            'This listing has a prompt-injection alert. Review it first or choose “Write resume around it”.',
          );
        }
      }
      return yield* queueResume(
        db,
        actor.organizationId,
        input.id,
        `resume:${actor.organizationId}:${input.id}:${input.at}`,
        false,
        input.allowFlagged === true,
      );
    }),
});
