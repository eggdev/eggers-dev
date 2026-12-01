import { setStage } from '@repo/jobs/contract/jobs';
import { queueResume } from '@repo/jobs/jobs/write-resume';
import { findJob, jobChange, saveJob } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Writes the stage of a job. The pull never writes a stage, so the owner's stage stands. */
export const setStageServer = serverChange(setStage, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* findJob(db, actor.organizationId, input.id);
      if (!current) {
        return yield* refuse('not-found', 'This job is not in your list.');
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const resume =
        input.stage === 'Saved' && current.stage !== 'Saved'
          ? yield* queueResume(
              db,
              actor.organizationId,
              input.id,
              `resume:saved:${actor.organizationId}:${input.id}:${input.at}`,
              true,
            )
          : [];
      return [
        ...resume,
        jobChange(yield* saveJob(db, { ...current, stage: input.stage, updatedAt: now })),
      ];
    }),
});
