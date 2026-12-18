import { saveResumeSnapshot } from '@repo/jobs/contract/resume';
import { appendResumeSnapshot } from '@repo/jobs/contract/resume-snapshots';
import { snapshotDocumentFromDb } from '@repo/jobs/repo/resume-snapshot-doc';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Saves an immutable snapshot of the job's current resume lines immediately. */
export const saveResumeSnapshotServer = serverChange(saveResumeSnapshot, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* findResume(db, actor.organizationId, input.id);
      if (!current || current.state === 'writing' || current.lines.length === 0) {
        return yield* refuse(
          'invalid-value',
          current?.state === 'writing'
            ? 'Wait for the current resume write to finish before saving a version.'
            : 'Wait for a resume before saving a version.',
        );
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const document = yield* snapshotDocumentFromDb(
        db,
        actor.organizationId,
        input.id,
        current.lines,
      );
      const snapshots = appendResumeSnapshot(current.snapshots, {
        lines: current.lines,
        bankVersion: current.bankVersion,
        reason: 'manual',
        savedAt: now.toISOString(),
        document,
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
