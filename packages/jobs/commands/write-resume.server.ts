import { generalResumeId, writeResume } from '@repo/jobs/contract/resume';
import { queueResume } from '@repo/jobs/jobs/write-resume';
import { findFit } from '@repo/jobs/repo/fits';
import { findJob } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

export const writeResumeServer = serverChange(writeResume, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      if (input.id !== generalResumeId) {
        if (!(yield* findJob(db, actor.organizationId, input.id))) {
          return yield* refuse('not-found', 'This job is not in your list.');
        }
        if ((yield* findFit(db, actor.organizationId, input.id))?.state !== 'rated') {
          return yield* refuse('invalid-value', 'Rate this job before writing a resume.');
        }
      }
      return yield* queueResume(
        db,
        actor.organizationId,
        input.id,
        `resume:${actor.organizationId}:${input.id}:${input.at}`,
        false,
      );
    }),
});
