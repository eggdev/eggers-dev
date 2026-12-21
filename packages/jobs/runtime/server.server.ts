import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { addContactServer } from '@repo/jobs/commands/add-contact.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { checkCompanyApplyServer } from '@repo/jobs/commands/check-company-apply.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { editApplicationServer } from '@repo/jobs/commands/edit-application.server';
import { editCompanyServer } from '@repo/jobs/commands/edit-company.server';
import { editContactServer } from '@repo/jobs/commands/edit-contact.server';
import { editJobServer } from '@repo/jobs/commands/edit-job.server';
import { editLinkedInServer } from '@repo/jobs/commands/edit-linkedin.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import { editResumeServer } from '@repo/jobs/commands/edit-resume.server';
import { indexDirectoryServer } from '@repo/jobs/commands/index-directory.server';
import { pullNowServer } from '@repo/jobs/commands/pull-now.server';
import { rateJobServer } from '@repo/jobs/commands/rate-job.server';
import { removeCompanyServer } from '@repo/jobs/commands/remove-company.server';
import { removeContactServer } from '@repo/jobs/commands/remove-contact.server';
import { saveResumeSnapshotServer } from '@repo/jobs/commands/save-resume-snapshot.server';
import { setSourceServer } from '@repo/jobs/commands/set-source.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import { writeInterviewPrepServer } from '@repo/jobs/commands/write-interview-prep.server';
import { writeLinkedInServer } from '@repo/jobs/commands/write-linkedin.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import { jobsContract } from '@repo/jobs/contract/jobs';
import { checkApplyGuide } from '@repo/jobs/jobs/check-apply-guide';
import { indexDirectoryBoards, indexDirectoryOften } from '@repo/jobs/jobs/index-directory';
import { pullBoards, pullBoardsHourly } from '@repo/jobs/jobs/pull-boards';
import { checkModel, checkModelOften, rateJobs, rateNewJobs } from '@repo/jobs/jobs/rate-job';
import { readCatalog, readCatalogOften } from '@repo/jobs/jobs/read-catalog';
import { readHackerNews, readHackerNewsDaily } from '@repo/jobs/jobs/read-hn';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { readX, readXOften } from '@repo/jobs/jobs/read-x';
import { writeInterviewPrep } from '@repo/jobs/jobs/write-interview-prep';
import { writeLinkedIn } from '@repo/jobs/jobs/write-linkedin';
import { writeResumes } from '@repo/jobs/jobs/write-resume';
import { migrations } from '@repo/jobs/repo/migrations';
import { searchBoardOpeningsRoute } from '@repo/jobs/runtime/board-search-route.server';
import { readBoardOpeningsRoute, readPublicResumeRoute } from '@repo/jobs/runtime/routes.server';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { migratePackage } from '@repo/sync/service/migrations';
import { serverPackage } from '@repo/sync/service/server-package.server';

/** Runs the migrations of the jobs tables. drizzle-kit writes them. */
export function migrateJobs(db: DrizzleDatabase) {
  return migratePackage(db, 'jobs', migrations);
}

/**
 * The server half of the jobs package: the server change of each command,
 * its jobs with the hourly pull, the reads of the catalog, Hacker News and
 * X, the fit ratings and the check of the model, and its migrations. Its
 * HTTP routes read one board for the owner and the general resume for visitors. The jobs need `JobBoards`,
 * `HackerNews`, `XPosts` and `Model`, which the composition root of the API
 * provides. The server app lists it in `packages`.
 */
export const jobsServer = serverPackage(jobsContract, {
  routes: [readBoardOpeningsRoute, searchBoardOpeningsRoute, readPublicResumeRoute],
  changes: [
    addCompanyServer,
    editCompanyServer,
    removeCompanyServer,
    checkCompanyApplyServer,
    editPreferencesServer,
    pullNowServer,
    indexDirectoryServer,
    addJobServer,
    editJobServer,
    setStageServer,
    deleteJobServer,
    rateJobServer,
    writeResumeServer,
    editResumeServer,
    saveResumeSnapshotServer,
    writeInterviewPrepServer,
    writeLinkedInServer,
    editLinkedInServer,
    editApplicationServer,
    addContactServer,
    editContactServer,
    removeContactServer,
    setSourceServer,
  ],
  jobs: [
    pullBoards,
    indexDirectoryBoards,
    readPosting,
    checkApplyGuide,
    writeResumes,
    writeInterviewPrep,
    writeLinkedIn,
    rateJobs,
    rateNewJobs,
    checkModel,
    readCatalog,
    readHackerNews,
    readX,
  ],
  schedules: [
    pullBoardsHourly,
    indexDirectoryOften,
    checkModelOften,
    readCatalogOften,
    readHackerNewsDaily,
    readXOften,
  ],
  migrate: migrateJobs,
});
