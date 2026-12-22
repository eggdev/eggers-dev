import * as Applications from '@repo/jobs/contract/applications';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as ResumeSnapshots from '@repo/jobs/contract/resume-snapshots';
import * as CheckApplyGuide from '@repo/jobs/jobs/check-apply-guide';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import * as WriteInterviewPrep from '@repo/jobs/jobs/write-interview-prep';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Fits from '@repo/jobs/repo/fits';
import * as JobsModule from '@repo/jobs/repo/jobs';
import { snapshotDocumentFromDb } from '@repo/jobs/repo/resume-snapshot-doc';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as Publication from '@repo/jobs/service/publication.server';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Jobs3 from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

function queueSavedFollowups(
  db: SqlDatabase,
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
      : yield* WriteResume.queueResume(
          db,
          organizationId,
          jobId,
          `resume:saved:${organizationId}:${jobId}:${at}`,
          true,
        );
    const outbox = yield* Jobs3.Outbox;
    if (needsDeepUpgrade) {
      yield* outbox.enqueue(
        db,
        RateJob.rateJobs,
        { jobId, asked: false, mode: 'deep' },
        { id: `jobs/rate:saved:${organizationId}:${jobId}:${at}`, organizationId },
      );
    }
    yield* CheckApplyGuide.queueCompanyApplyCheck(
      db,
      organizationId,
      { company, jobUrl: url },
      outbox,
    );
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
export const setStageServer = Publication.serverChange(Jobs.setStage, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* JobsModule.findJob(db, actor.organizationId, input.id);
      if (!current) {
        return yield* refuse('not-found', 'This job is not in your list.');
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const currentFit = yield* Fits.findFit(db, actor.organizationId, input.id);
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
      const staged = JobsModule.jobToRow(
        Applications.withStage(JobsModule.jobToRecord(current), input.stage, input.at),
        actor.organizationId,
      );
      const promptAlerts = PromptGuard.reconcilePromptAlerts(
        staged.promptAlerts,
        staged,
        undefined,
        false,
        currentFit,
      );
      const stagedJob = { ...staged, promptAlerts: [...promptAlerts], updatedAt: now };

      const appliedSnapshot =
        input.stage === 'Applied' && current.stage !== 'Applied'
          ? yield* Effect.gen(function* () {
              const currentResume = yield* Resumes.findResume(db, actor.organizationId, input.id);
              if (!currentResume || currentResume.lines.length === 0) {
                return [];
              }
              const document = yield* snapshotDocumentFromDb(
                db,
                actor.organizationId,
                input.id,
                currentResume.lines,
              );
              const snapshots = ResumeSnapshots.appendResumeSnapshot(currentResume.snapshots, {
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
                Resumes.resumeChange(
                  yield* Resumes.saveResume(db, {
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
        !PromptGuard.hasJobAlerts(stagedJob, currentFit) &&
        (stagedJob.posting.trim() !== '' || currentFit?.state === 'rated')
          ? yield* WriteInterviewPrep.queueInterviewPrep(
              db,
              actor.organizationId,
              input.id,
              false,
              true,
            )
          : [];

      return [
        ...resume,
        ...appliedSnapshot,
        ...prep,
        JobsModule.jobChange(yield* JobsModule.saveJob(db, stagedJob)),
      ];
    }),
});
