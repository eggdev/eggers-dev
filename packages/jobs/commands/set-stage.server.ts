import { withStage } from '@repo/jobs/contract/applications';
import { setStage } from '@repo/jobs/contract/jobs';
import { reconcilePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import { rateJobs } from '@repo/jobs/jobs/rate-job';
import { queueResume } from '@repo/jobs/jobs/write-resume';
import { findFit } from '@repo/jobs/repo/fits';
import { findJob, jobChange, jobToRecord, jobToRow, saveJob } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Outbox } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/**
 * Writes the stage of a job, and keeps it in the history with the time the
 * owner set it. The first move to Applied or Interviewing sets the time of
 * the application, and a move to Applied the follow-up a week later, as the
 * local change does. The pull never writes a stage, so the owner's stage
 * stands.
 */
export const setStageServer = serverChange(setStage, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* findJob(db, actor.organizationId, input.id);
      if (!current) {
        return yield* refuse('not-found', 'This job is not in your list.');
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const currentFit = yield* findFit(db, actor.organizationId, input.id);
      const needsDeepUpgrade =
        input.stage === 'Saved' &&
        current.stage !== 'Saved' &&
        currentFit?.state === 'rated' &&
        currentFit.depth === 'quick' &&
        (currentFit.stops ?? []).length === 0;
      const resume =
        input.stage === 'Saved' && current.stage !== 'Saved' && !needsDeepUpgrade
          ? yield* queueResume(
              db,
              actor.organizationId,
              input.id,
              `resume:saved:${actor.organizationId}:${input.id}:${input.at}`,
              true,
            )
          : [];
      if (needsDeepUpgrade) {
        const outbox = yield* Outbox;
        yield* outbox.enqueue(
          db,
          rateJobs,
          { jobId: input.id, asked: false, mode: 'deep' },
          {
            id: `jobs/rate:saved:${actor.organizationId}:${input.id}:${input.at}`,
            organizationId: actor.organizationId,
          },
        );
      }
      const staged = jobToRow(
        withStage(jobToRecord(current), input.stage, input.at),
        actor.organizationId,
      );
      const promptAlerts = reconcilePromptAlerts(staged.promptAlerts, staged);
      return [
        ...resume,
        jobChange(
          yield* saveJob(db, { ...staged, promptAlerts: [...promptAlerts], updatedAt: now }),
        ),
      ];
    }),
});
