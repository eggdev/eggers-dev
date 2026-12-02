import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { addContactServer } from '@repo/jobs/commands/add-contact.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { editApplicationServer } from '@repo/jobs/commands/edit-application.server';
import { editCompanyServer } from '@repo/jobs/commands/edit-company.server';
import { editContactServer } from '@repo/jobs/commands/edit-contact.server';
import { editJobServer } from '@repo/jobs/commands/edit-job.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import { editResumeServer } from '@repo/jobs/commands/edit-resume.server';
import { pullNowServer } from '@repo/jobs/commands/pull-now.server';
import { rateJobServer } from '@repo/jobs/commands/rate-job.server';
import { removeCompanyServer } from '@repo/jobs/commands/remove-company.server';
import { removeContactServer } from '@repo/jobs/commands/remove-contact.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import { jobsContract } from '@repo/jobs/contract/jobs';
import { pullBoards, pullBoardsHourly } from '@repo/jobs/jobs/pull-boards';
import { checkModel, checkModelOften, rateJobs, rateNewJobs } from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { writeResumes } from '@repo/jobs/jobs/write-resume';
import { migrations } from '@repo/jobs/repo/migrations';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { migratePackage } from '@repo/sync/service/migrations';
import { serverPackage } from '@repo/sync/service/server-package.server';

/** Runs the migrations of the jobs tables. drizzle-kit writes them. */
export function migrateJobs(db: DrizzleDatabase) {
  return migratePackage(db, 'jobs', migrations);
}

/**
 * The server half of the jobs package: the server change of each command,
 * its jobs with the hourly pull, the fit ratings and the check of the model,
 * and its migrations. It has no HTTP route, so nothing of jobs is public. The
 * jobs need `JobBoards` and `Model`, which the composition root of the API
 * provides. The server app lists it in `packages`.
 */
export const jobsServer = serverPackage(jobsContract, {
  changes: [
    addCompanyServer,
    editCompanyServer,
    removeCompanyServer,
    editPreferencesServer,
    pullNowServer,
    addJobServer,
    editJobServer,
    setStageServer,
    deleteJobServer,
    rateJobServer,
    writeResumeServer,
    editResumeServer,
    editApplicationServer,
    addContactServer,
    editContactServer,
    removeContactServer,
  ],
  jobs: [pullBoards, readPosting, writeResumes, rateJobs, rateNewJobs, checkModel],
  schedules: [pullBoardsHourly, checkModelOften],
  migrate: migrateJobs,
});
