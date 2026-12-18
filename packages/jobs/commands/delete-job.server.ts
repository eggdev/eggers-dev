import { deleteJob } from '@repo/jobs/contract/jobs';
import { generalResumeId } from '@repo/jobs/contract/resume';
import { contactRemoval, deleteContactsOfJob } from '@repo/jobs/repo/contacts';
import { dismissPosting } from '@repo/jobs/repo/dismissed';
import { deleteFitRow, fitRemoval } from '@repo/jobs/repo/fits';
import { deleteInterviewPrep, interviewPrepRemoval } from '@repo/jobs/repo/interview-prep';
import { deleteJobRow, jobRemoval } from '@repo/jobs/repo/jobs';
import { deleteResume, resumeRemoval } from '@repo/jobs/repo/resumes';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Deletes a job, and remembers its posting in the same transaction, so a
 * later pull does not add it again. Its fit rating, its resume and its
 * contacts go with it. A job that
 * is gone already stays gone.
 */
export const deleteJobServer = serverChange(deleteJob, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      if (input.id === generalResumeId) {
        return [];
      }
      const { organizationId } = actor;
      const rows = yield* deleteJobRow(db, organizationId, input.id);
      const now = new Date(yield* Clock.currentTimeMillis);
      for (const row of rows) {
        if (row.postingKey !== '') {
          yield* dismissPosting(db, organizationId, row.postingKey, now);
        }
      }
      const fits = yield* deleteFitRow(db, organizationId, input.id);
      const resumes = yield* deleteResume(db, organizationId, input.id);
      const preps = yield* deleteInterviewPrep(db, organizationId, input.id);
      const contacts = yield* deleteContactsOfJob(db, organizationId, input.id);
      return [
        ...rows.map(jobRemoval),
        ...fits.map(fitRemoval),
        ...resumes.map(resumeRemoval),
        ...preps.map(interviewPrepRemoval),
        ...contacts.map(contactRemoval),
      ];
    }),
});
