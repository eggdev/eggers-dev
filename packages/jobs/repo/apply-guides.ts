import { companyApplyGuideRecord } from '@repo/jobs/contract/apply-guide';
import type { CompanyApplyGuide } from '@repo/jobs/contract/apply-guide';
import { companyKeyOf } from '@repo/jobs/contract/company-rules';
import { jobsCompanyApplyGuides } from '@repo/jobs/repo/apply-guide-schema';
import type { CompanyApplyGuideRow } from '@repo/jobs/repo/apply-guide-schema';
import { upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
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
  upsertChange(companyApplyGuideRecord, applyGuideToRecord(row), {
    organizationId: row.organizationId,
  });

export function findApplyGuide(
  db: DrizzleDatabase,
  organizationId: string,
  companyOrKey: string,
): Effect.Effect<CompanyApplyGuideRow | null, unknown> {
  const id = companyKeyOf(companyOrKey);
  if (!id) {
    return Effect.succeed(null);
  }
  return db
    .select()
    .from(jobsCompanyApplyGuides)
    .where(
      and(
        eq(jobsCompanyApplyGuides.organizationId, organizationId),
        eq(jobsCompanyApplyGuides.id, id),
      ),
    )
    .pipe(Effect.map((rows) => rows[0] ?? null));
}

export function readApplyGuides(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsCompanyApplyGuides)
    .where(eq(jobsCompanyApplyGuides.organizationId, organizationId));
}

export function saveApplyGuide(db: DrizzleDatabase, row: CompanyApplyGuideRow) {
  const { organizationId: _, id: __, ...fields } = row;
  return db
    .insert(jobsCompanyApplyGuides)
    .values(row)
    .onConflictDoUpdate({
      target: [jobsCompanyApplyGuides.organizationId, jobsCompanyApplyGuides.id],
      set: fields,
    })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsCompanyApplyGuides))));
}
