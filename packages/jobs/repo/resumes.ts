import * as Resume from '@repo/jobs/contract/resume';
import * as Rows from '@repo/jobs/repo/rows-fits';
import type { ResumeRow } from '@repo/jobs/repo/rows-fits';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import type * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export const resumeToRecord = (row: ResumeRow) => ({
  id: row.id,
  state: row.state,
  problem: row.problem,
  bankVersion: row.bankVersion,
  lines: row.lines.map((line) => ({ ...line, factIds: [...line.factIds] })),
  ...(row.lineEdit ? { lineEdit: row.lineEdit } : {}),
  snapshots: row.snapshots.map((snap) => ({
    ...snap,
    lines: snap.lines.map((line) => ({ ...line, factIds: [...line.factIds] })),
  })),
  updatedAt: row.updatedAt.toISOString(),
});
export const resumeChange = (row: ResumeRow) =>
  Change.upsertChange(Resume.resumeRecord, resumeToRecord(row), {
    organizationId: row.organizationId,
  });
export const resumeRemoval = (row: ResumeRow) =>
  Change.deleteChange(Resume.resumeRecord, resumeToRecord(row), {
    organizationId: row.organizationId,
  });

/** A queued inline edit whose check is still running. */
export const hasPendingLineEdit = (row: ResumeRow) => Boolean(row.lineEdit && !row.lineEdit.reason);

/** A new edit version, including when two writes share a millisecond. */
export const nextEditVersion = (current: ResumeRow, millis: number) =>
  new Date(Math.max(millis, current.updatedAt.getTime() + 1));

export function findResume(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return Sql.rows(
    db,
    Rows.decodeResumeRow,
    `SELECT * FROM jobs_resumes WHERE organization_id = ? AND id = ?`,
    [organizationId, id],
  ).pipe(Effect.map((rows) => rows[0]));
}
export function readResumes(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeResumeRow,
    'SELECT * FROM jobs_resumes WHERE organization_id = ?',
    [organizationId],
  ).pipe(Effect.map((rows) => rows.map(resumeToRecord)));
}
export function saveResume(
  db: SyncDb.SqlDatabase,
  row: Omit<ResumeRow, 'snapshots'> & { readonly snapshots?: ResumeRow['snapshots'] },
) {
  const normalized: ResumeRow = { ...row, snapshots: row.snapshots ?? [] };
  return Sql.upsert(
    db,
    'jobs_resumes',
    Rows.decodeResumeRow,
    Rows.encodeResumeRow(normalized),
  ).pipe(Effect.flatMap(storedRow('jobs_resumes')));
}
export function deleteResume(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return Sql.rows(
    db,
    Rows.decodeResumeRow,
    `DELETE FROM jobs_resumes WHERE organization_id = ? AND id = ? RETURNING *`,
    [organizationId, id],
  );
}
