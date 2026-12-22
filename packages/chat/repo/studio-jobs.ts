import * as Chat from '@repo/chat/contract/chat';
import * as SyncDb from '@repo/sync/service/database';

type JobName = {
  readonly id: string;
  readonly title: string;
  readonly company: string;
};

type RecentJob = JobName & {
  readonly stage: string;
  readonly score: number;
  readonly prompt_alerts: string;
};

type DetailedJob = JobName & {
  readonly place: string;
  readonly url: string;
  readonly department: string;
  readonly posting: string;
  readonly prompt_alerts: string;
  readonly state: string | null;
  readonly score: number | null;
  readonly recommendation: string | null;
  readonly summary: string | null;
  readonly strengths: string | null;
  readonly gaps: string | null;
  readonly stops: string | null;
  readonly grade: string | null;
  readonly qualifications: string | null;
  readonly skills: string | null;
  readonly technologies: string | null;
};

export function recentJobs(db: SyncDb.SqlDatabase, organizationId: string) {
  return db.unsafe<RecentJob>(
    `SELECT job.id, job.title, job.company, job.stage, job.prompt_alerts,
            CASE WHEN fit.state = 'rated' THEN fit.score ELSE -1 END AS score
     FROM jobs_jobs AS job
     LEFT JOIN jobs_fits AS fit ON fit.organization_id = job.organization_id AND fit.id = job.id
     WHERE job.organization_id = ?
     ORDER BY job.found_at DESC, job.id
     LIMIT ?`,
    [organizationId, Chat.studioChatLimits.jobs],
  );
}

/** Only titles and companies are needed to resolve a name in the owner's message. */
export function jobNames(db: SyncDb.SqlDatabase, organizationId: string) {
  return db.unsafe<JobName>(
    `SELECT id, title, company FROM jobs_jobs
     WHERE organization_id = ?
     ORDER BY found_at DESC, id`,
    [organizationId],
  );
}

export function jobDetails(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  ids: ReadonlyArray<string>,
) {
  return db.unsafe<DetailedJob>(
    `SELECT job.id, job.title, job.company, job.place, job.url, job.department, job.posting,
            job.prompt_alerts, fit.state, fit.score, fit.recommendation, fit.summary,
            fit.strengths, fit.gaps, fit.stops, fit.grade, fit.qualifications, fit.skills,
            fit.technologies
     FROM jobs_jobs AS job
     LEFT JOIN jobs_fits AS fit ON fit.organization_id = job.organization_id AND fit.id = job.id
     WHERE job.organization_id = ? AND job.id IN (SELECT value FROM json_each(?))
     ORDER BY job.found_at DESC, job.id`,
    [organizationId, SyncDb.jsonListParam(ids)],
  );
}
