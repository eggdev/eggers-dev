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
import * as Jobs from '@repo/jobs/contract/jobs';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as CheckApplyGuide from '@repo/jobs/jobs/check-apply-guide';
import * as IndexDirectory from '@repo/jobs/jobs/index-directory';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import * as ReadHn from '@repo/jobs/jobs/read-hn';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as ReadX from '@repo/jobs/jobs/read-x';
import * as WriteInterviewPrep from '@repo/jobs/jobs/write-interview-prep';
import * as WriteLinkedin from '@repo/jobs/jobs/write-linkedin';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import { migrations } from '@repo/jobs/repo/migrations';
import { searchBoardOpeningsRoute } from '@repo/jobs/runtime/board-search-route.server';
import { studioQueryRoutes } from '@repo/jobs/runtime/query-routes.server';
import * as Routes from '@repo/jobs/runtime/routes.server';
import * as Fields from '@repo/sync/contract/fields';
import * as SyncDb from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';
import * as ServerPackage from '@repo/sync/service/server-package.server';
import { Clock, Effect } from 'effect';

const alertBackfillName = '0016_backfill_prompt_alerts';
const serverSyncGroupsName = '0017_server_side_sync_groups';

type AlertScanRow = {
  readonly rowid: number;
  readonly organization_id: string;
  readonly id: string;
  readonly title: string;
  readonly company: string;
  readonly department: string;
  readonly place: string;
  readonly posting: string;
  readonly prompt_alerts: string;
  readonly summary: string | null;
  readonly strengths: string | null;
  readonly qualifications: string | null;
  readonly gaps: string | null;
  readonly skills: string | null;
  readonly technologies: string | null;
  readonly stops: string | null;
};

function backfillPromptAlerts(db: SqlDatabase) {
  return Effect.gen(function* () {
    const applied = yield* db.unsafe('SELECT 1 FROM "__migrations_jobs" WHERE name = ? LIMIT 1', [
      alertBackfillName,
    ]);
    if (applied.length > 0) {
      return;
    }
    let lastRowid = 0;
    const batchSize = 200;
    for (;;) {
      const rows = yield* db.unsafe<AlertScanRow>(
        `SELECT j.rowid, j.organization_id, j.id, j.title, j.company, j.department, j.place, j.posting, j.prompt_alerts,
                f.summary, f.strengths, f.qualifications, f.gaps, f.skills, f.technologies, f.stops
         FROM jobs_jobs j
         LEFT JOIN jobs_fits f ON f.organization_id = j.organization_id AND f.id = j.id
         WHERE j.rowid > ? AND j.prompt_alerts = '[]'
         ORDER BY j.rowid ASC LIMIT ?`,
        [lastRowid, batchSize],
      );
      if (rows.length === 0) {
        break;
      }
      lastRowid = SyncDb.asNumber(rows.at(-1)?.rowid);
      for (const row of rows) {
        const fit =
          row.summary === null &&
          row.strengths === null &&
          row.qualifications === null &&
          row.gaps === null &&
          row.skills === null &&
          row.technologies === null &&
          row.stops === null
            ? undefined
            : {
                summary: row.summary,
                strengths: SyncDb.fromJson(
                  row.strengths,
                  Fields.list(Fields.shape({ text: 'string' })),
                ),
                qualifications: SyncDb.fromJson(
                  row.qualifications,
                  Fields.list(Fields.shape({ text: 'string' })),
                ),
                gaps: SyncDb.fromJson(row.gaps, Fields.list('string')),
                skills: SyncDb.fromJson(row.skills, Fields.list(Fields.shape({ name: 'string' }))),
                technologies: SyncDb.fromJson(
                  row.technologies,
                  Fields.list(Fields.shape({ name: 'string' })),
                ),
                stops: SyncDb.fromJson(row.stops, Fields.list(Fields.shape({ text: 'string' }))),
              };
        const alerts = PromptGuard.allJobAlertsOf(
          {
            title: row.title,
            company: row.company,
            department: row.department,
            place: row.place,
            posting: row.posting,
            promptAlerts: [],
          },
          fit,
        );
        if (alerts.length > 0) {
          yield* db.unsafe(
            'UPDATE jobs_jobs SET prompt_alerts = ? WHERE organization_id = ? AND id = ?',
            [SyncDb.toJson(alerts), row.organization_id, row.id],
          );
        }
      }
    }
    const now = yield* Clock.currentTimeMillis;
    yield* db.unsafe(
      'INSERT INTO "__migrations_jobs" (hash, created_at, name, applied_at) VALUES (?, ?, ?, ?)',
      [alertBackfillName, now, alertBackfillName, new Date(now).toISOString()],
    );
  });
}

function moveServerSyncGroups(db: SqlDatabase) {
  return Effect.gen(function* () {
    const applied = yield* db.unsafe('SELECT 1 FROM "__migrations_jobs" WHERE name = ? LIMIT 1', [
      serverSyncGroupsName,
    ]);
    if (applied.length > 0) {
      return;
    }
    yield* db.withTransaction(
      Effect.gen(function* () {
        yield* db.unsafe(
          `UPDATE sync_records SET groups = '["jobs-server:' || organization_id || '"]'
           WHERE model IN ('Job', 'Fit', 'Resume', 'InterviewPrep', 'Contact', 'JobContact', 'BoardSummary', 'CompanyApplyGuide')
             AND groups != '["jobs-server:' || organization_id || '"]'`,
        );
        const now = yield* Clock.currentTimeMillis;
        yield* db.unsafe(
          'INSERT INTO "__migrations_jobs" (hash, created_at, name, applied_at) VALUES (?, ?, ?, ?)',
          [serverSyncGroupsName, now, serverSyncGroupsName, new Date(now).toISOString()],
        );
      }),
    );
  });
}

/** Runs the bundled migrations of the jobs tables, backfills prompt alerts once, and moves heavy sync records server-side once. */
export function migrateJobs(db: SqlDatabase) {
  return Migrations.migratePackage(db, 'jobs', migrations).pipe(
    Effect.andThen(backfillPromptAlerts(db)),
    Effect.andThen(moveServerSyncGroups(db)),
  );
}

/**
 * The server half of the jobs package: the server change of each command,
 * its jobs with the hourly pull, the reads of the catalog, Hacker News and
 * X, the fit ratings and the check of the model, and its migrations. Its
 * HTTP routes read one board for the owner and the general resume for visitors. The jobs need `JobBoards`,
 * `HackerNews`, `XPosts` and `Model`, which the composition root of the API
 * provides. The server app lists it in `packages`.
 */
export const jobsServer = ServerPackage.serverPackage(Jobs.jobsContract, {
  routes: [
    Routes.readBoardOpeningsRoute,
    searchBoardOpeningsRoute,
    Routes.readPublicResumeRoute,
    ...studioQueryRoutes,
  ],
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
    PullBoards.pullBoards,
    IndexDirectory.indexDirectoryBoards,
    readPosting,
    CheckApplyGuide.checkApplyGuide,
    WriteResume.writeResumes,
    WriteInterviewPrep.writeInterviewPrep,
    WriteLinkedin.writeLinkedIn,
    RateJob.rateJobs,
    RateJob.rateNewJobs,
    RateJob.checkModel,
    ReadCatalog.readCatalog,
    ReadHn.readHackerNews,
    ReadX.readX,
  ],
  schedules: [
    PullBoards.pullBoardsHourly,
    IndexDirectory.indexDirectoryOften,
    RateJob.checkModelOften,
    ReadCatalog.readCatalogOften,
    ReadHn.readHackerNewsDaily,
    ReadX.readXOften,
  ],
  migrate: migrateJobs,
});
