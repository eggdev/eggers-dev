import * as Resume from '@repo/jobs/contract/resume';
import * as ResumeSnapshotDoc from '@repo/jobs/repo/resume-snapshot-doc';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as Publication from '@repo/jobs/service/publication.server';
import { Clock, Effect } from 'effect';

/** Saves an immutable snapshot of the job's current resume lines immediately. */
export const saveResumeSnapshotServer = Publication.serverChange(Resume.saveResumeSnapshot, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* Resumes.findResume(db, actor.organizationId, input.id);
      if (!current || current.state === 'writing' || current.lines.length === 0) {
        return yield* refuse(
          'invalid-value',
          current?.state === 'writing'
            ? 'Wait for the current resume write to finish before saving a version.'
            : 'Wait for a resume before saving a version.',
        );
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      return yield* ResumeSnapshotDoc.saveResumeSnapshotChange(
        db,
        actor.organizationId,
        input.id,
        current,
        'manual',
        now,
      );
    }),
});
