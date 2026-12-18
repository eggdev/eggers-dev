import { saveResumeSnapshot } from '@repo/jobs/contract/resume';
import { appendResumeSnapshot } from '@repo/jobs/contract/resume-snapshots';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Saves an immutable snapshot of the job's current resume lines immediately. */
export const saveResumeSnapshotServer = serverChange(saveResumeSnapshot, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* findResume(db, actor.organizationId, input.id);
      if (!current || current.lines.length === 0) {
        return yield* refuse('invalid-value', 'Wait for a resume before saving a version.');
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const snapshots = appendResumeSnapshot(current.snapshots, {
        lines: current.lines,
        bankVersion: current.bankVersion,
        reason: 'manual',
        savedAt: now.toISOString(),
      });
      if (JSON.stringify(snapshots) === JSON.stringify(current.snapshots)) {
        return [];
      }
      return [
        resumeChange(
          yield* saveResume(db, {
            ...current,
            snapshots,
            updatedAt: now,
          }),
        ),
      ];
    }),
});
