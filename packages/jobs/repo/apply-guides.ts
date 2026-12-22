import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import type { CompanyApplyGuide } from '@repo/jobs/contract/apply-guide';
import * as CompanyRules from '@repo/jobs/contract/company-rules';
import * as Rows from '@repo/jobs/repo/rows-boards';
import type { CompanyApplyGuideRow } from '@repo/jobs/repo/rows-boards';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import type * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export function applyGuideToRecord(row: CompanyApplyGuideRow): CompanyApplyGuide {
  return {
    id: row.id,
    company: row.company,
    careersUrl: row.careersUrl,
    channel: row.channel,
    email: row.email,
    subjectHint: row.subjectHint,
    externalUrl: row.externalUrl,
    artifacts: row.artifacts,
    snippet: row.snippet,
    overridesAts: row.overridesAts,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? '',
    lastProblem: row.lastProblem,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const applyGuideChange = (row: CompanyApplyGuideRow) =>
  Change.upsertChange(ApplyGuide.companyApplyGuideRecord, applyGuideToRecord(row), {
    organizationId: row.organizationId,
  });

export function findApplyGuide(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  companyOrKey: string,
): Effect.Effect<CompanyApplyGuideRow | null, unknown> {
  const id = CompanyRules.companyKeyOf(companyOrKey);
  if (!id) {
    return Effect.succeed(null);
  }
  return Sql.rows(
    db,
    Rows.decodeCompanyApplyGuideRow,
    `SELECT * FROM jobs_company_apply_guides WHERE organization_id = ? AND id = ?`,
    [organizationId, id],
  ).pipe(Effect.map((rows) => rows[0] ?? null));
}

export function readApplyGuides(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeCompanyApplyGuideRow,
    'SELECT * FROM jobs_company_apply_guides WHERE organization_id = ?',
    [organizationId],
  );
}

export function saveApplyGuide(db: SyncDb.SqlDatabase, row: CompanyApplyGuideRow) {
  return Sql.upsert(
    db,
    'jobs_company_apply_guides',
    Rows.decodeCompanyApplyGuideRow,
    Rows.encodeCompanyApplyGuideRow(row),
  ).pipe(Effect.flatMap(storedRow('jobs_company_apply_guides')));
}
