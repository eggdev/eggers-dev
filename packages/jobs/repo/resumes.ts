import { resumeRecord } from '@repo/jobs/contract/resume';
import { jobsResumes } from '@repo/jobs/repo/schema';
import type { ResumeRow } from '@repo/jobs/repo/schema';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
import { Effect } from 'effect';

export const resumeToRecord = (row: ResumeRow) => ({
  id: row.id,
  state: row.state,
  problem: row.problem,
  bankVersion: row.bankVersion,
  lines: row.lines.map((line) => ({ ...line, factIds: [...line.factIds] })),
  snapshots: row.snapshots.map((snap) => ({
    ...snap,
    lines: snap.lines.map((line) => ({ ...line, factIds: [...line.factIds] })),
  })),
  updatedAt: row.updatedAt.toISOString(),
});
export const resumeChange = (row: ResumeRow) =>
  upsertChange(resumeRecord, resumeToRecord(row), { organizationId: row.organizationId });
export const resumeRemoval = (row: ResumeRow) =>
  deleteChange(resumeRecord, resumeToRecord(row), { organizationId: row.organizationId });
export function findResume(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(jobsResumes)
    .where(and(eq(jobsResumes.organizationId, organizationId), eq(jobsResumes.id, id)))
    .pipe(Effect.map((rows) => rows[0]));
}
export function readResumes(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsResumes)
    .where(eq(jobsResumes.organizationId, organizationId))
    .pipe(Effect.map((rows) => rows.map(resumeToRecord)));
}
export function saveResume(
  db: DrizzleDatabase,
  row: Omit<ResumeRow, 'snapshots'> & { readonly snapshots?: ResumeRow['snapshots'] },
) {
  const normalized: ResumeRow = { ...row, snapshots: row.snapshots ?? [] };
  const { id: _id, organizationId: _organizationId, ...fields } = normalized;
  return db
    .insert(jobsResumes)
    .values(normalized)
    .onConflictDoUpdate({ target: [jobsResumes.organizationId, jobsResumes.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsResumes))));
}
export function deleteResume(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .delete(jobsResumes)
    .where(and(eq(jobsResumes.organizationId, organizationId), eq(jobsResumes.id, id)))
    .returning();
}
