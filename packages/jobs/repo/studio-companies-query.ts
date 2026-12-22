import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import type * as Query from '@repo/jobs/types/studio-query';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

export type CompanyJobRow = JobQuery.FitColumns & {
  readonly id: string;
  readonly company_id: string;
  readonly company: string;
  readonly url: string;
  readonly posting_key: string;
};

export function companyJobRows(
  db: SyncDb.SqlDatabase,
  organizationId: string,
): Effect.Effect<ReadonlyArray<CompanyJobRow>, unknown> {
  return db.unsafe<CompanyJobRow>(
    `SELECT
       j.id,
       j.company_id,
       j.company,
       j.url,
       j.posting_key,
       f.state AS fit_state,
       f.score,
       f.grade,
       f.recommendation,
       f.depth,
       ${JobQuery.stopLength} AS stop_count,
       f.rated_at
     ${JobQuery.jobJoin}
     WHERE j.organization_id = ?
     ORDER BY j.found_at DESC, j.id ASC`,
    [organizationId],
  );
}

export function companyJobsByIds(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  jobIds: ReadonlyArray<string>,
  query: Query.PageQuery,
): Effect.Effect<
  { readonly jobs: Query.JobSummary[]; readonly nextCursor: string | null; readonly total: number },
  unknown
> {
  if (jobIds.length === 0) {
    return Effect.succeed({ jobs: [], nextCursor: null, total: 0 });
  }
  return JobQuery.readPage(
    db,
    {
      sql: 'j.organization_id = ? AND j.id IN (SELECT value FROM json_each(?))',
      params: [organizationId, SyncDb.jsonListParam(jobIds)],
    },
    query,
  ).pipe(
    Effect.map((page) => ({
      jobs: page.rows.map(JobQuery.summaryOf),
      nextCursor: page.nextCursor,
      total: jobIds.length,
    })),
  );
}
