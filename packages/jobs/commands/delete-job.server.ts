import * as Jobs from '@repo/jobs/contract/jobs';
import * as Resume from '@repo/jobs/contract/resume';
import * as Contacts from '@repo/jobs/repo/contacts';
import * as Dismissed from '@repo/jobs/repo/dismissed';
import * as Fits from '@repo/jobs/repo/fits';
import * as InterviewPrep from '@repo/jobs/repo/interview-prep';
import * as JobsModule from '@repo/jobs/repo/jobs';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as Publication from '@repo/jobs/service/publication.server';
import { Clock, Effect } from 'effect';

/**
 * Deletes a job, and remembers its posting in the same transaction, so a
 * later pull does not add it again. Its fit rating, its resume and its
 * contacts go with it. A job that
 * is gone already stays gone.
 */
export const deleteJobServer = Publication.serverChange(Jobs.deleteJob, {
  run: (input, { db, actor }) =>
    Effect.gen(function* () {
      if (input.id === Resume.generalResumeId) {
        return [];
      }
      const { organizationId } = actor;
      const rows = yield* JobsModule.deleteJobRow(db, organizationId, input.id);
      const now = new Date(yield* Clock.currentTimeMillis);
      for (const row of rows) {
        if (row.postingKey !== '') {
          yield* Dismissed.dismissPosting(db, organizationId, row.postingKey, now);
        }
      }
      const fits = yield* Fits.deleteFitRow(db, organizationId, input.id);
      const resumes = yield* Resumes.deleteResume(db, organizationId, input.id);
      const preps = yield* InterviewPrep.deleteInterviewPrep(db, organizationId, input.id);
      const contacts = yield* Contacts.deleteContactsOfJob(db, organizationId, input.id);
      return [
        ...rows.map(JobsModule.jobRemoval),
        ...fits.map(Fits.fitRemoval),
        ...resumes.map(Resumes.resumeRemoval),
        ...preps.map(InterviewPrep.interviewPrepRemoval),
        ...contacts.map(Contacts.contactRemoval),
      ];
    }),
});
