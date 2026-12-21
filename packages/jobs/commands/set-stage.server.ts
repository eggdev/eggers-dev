import { withStage } from '@repo/jobs/contract/applications';
import { setStage } from '@repo/jobs/contract/jobs';
import { hasJobAlerts, reconcilePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import { appendResumeSnapshot } from '@repo/jobs/contract/resume-snapshots';
import { queueCompanyApplyCheck } from '@repo/jobs/jobs/check-apply-guide';
import { rateJobs } from '@repo/jobs/jobs/rate-job';
import { queueInterviewPrep } from '@repo/jobs/jobs/write-interview-prep';
import { queueResume } from '@repo/jobs/jobs/write-resume';
import { findFit } from '@repo/jobs/repo/fits';
import { findJob, jobChange, jobToRecord, jobToRow, saveJob } from '@repo/jobs/repo/jobs';
import { snapshotDocumentFromDb } from '@repo/jobs/repo/resume-snapshot-doc';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
import { serverChange } from '@repo/sync/commands/server-change.server';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Outbox } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

function queueSavedFollowups(
  db: DrizzleDatabase,
  organizationId: string,
  jobId: string,
  company: string,
  url: string,
  at: string,
  needsDeepUpgrade: boolean,
) {
  return Effect.gen(function* () {
    const resume = needsDeepUpgrade
      ? []
      : yield* queueResume(
          db,
          organizationId,
          jobId,
          `resume:saved:${organizationId}:${jobId}:${at}`,
          true,
        );
    const outbox = yield* Outbox;
    if (needsDeepUpgrade) {
      yield* outbox.enqueue(
        db,
        rateJobs,
        { jobId, asked: false, mode: 'deep' },
        { id: `jobs/rate:saved:${organizationId}:${jobId}:${at}`, organizationId },
      );
    }
    yield* queueCompanyApplyCheck(db, organizationId, { company, jobUrl: url }, outbox);
    return resume;
  });
}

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
      const saving = input.stage === 'Saved' && current.stage !== 'Saved';
      const resume = saving
        ? yield* queueSavedFollowups(
            db,
            actor.organizationId,
            input.id,
            current.company,
            current.url,
            input.at,
            needsDeepUpgrade,
          )
        : [];
      const staged = jobToRow(
        withStage(jobToRecord(current), input.stage, input.at),
        actor.organizationId,
      );
      const promptAlerts = reconcilePromptAlerts(staged.promptAlerts, staged);
      const stagedJob = { ...staged, promptAlerts: [...promptAlerts], updatedAt: now };

      const appliedSnapshot =
        input.stage === 'Applied' && current.stage !== 'Applied'
          ? yield* Effect.gen(function* () {
              const currentResume = yield* findResume(db, actor.organizationId, input.id);
              if (!currentResume || currentResume.lines.length === 0) {
                return [];
              }
              const document = yield* snapshotDocumentFromDb(
                db,
                actor.organizationId,
                input.id,
                currentResume.lines,
              );
              const snapshots = appendResumeSnapshot(currentResume.snapshots, {
                lines: currentResume.lines,
                bankVersion: currentResume.bankVersion,
                reason: 'applied',
                savedAt: now.toISOString(),
                document,
              });
              if (JSON.stringify(snapshots) === JSON.stringify(currentResume.snapshots)) {
                return [];
              }
              return [
                resumeChange(
                  yield* saveResume(db, {
                    ...currentResume,
                    snapshots,
                    updatedAt: currentResume.state === 'writing' ? currentResume.updatedAt : now,
                  }),
                ),
              ];
            })
          : [];

      const prep =
        input.stage === 'Interviewing' &&
        current.stage !== 'Interviewing' &&
        !hasJobAlerts(stagedJob, currentFit) &&
        (stagedJob.posting.trim() !== '' || currentFit?.state === 'rated')
          ? yield* queueInterviewPrep(db, actor.organizationId, input.id, false, true)
          : [];

      return [...resume, ...appliedSnapshot, ...prep, jobChange(yield* saveJob(db, stagedJob))];
    }),
});
