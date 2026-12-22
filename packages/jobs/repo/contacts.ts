import * as Applications from '@repo/jobs/contract/applications';
import type { Contact } from '@repo/jobs/contract/applications';
import * as RowsFits from '@repo/jobs/repo/rows-fits';
import type { ContactRow } from '@repo/jobs/repo/rows-fits';
import type * as RowsJobs from '@repo/jobs/repo/rows-jobs';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

/*
 * The rows of the contacts of jobs, and the records and changes that leave
 * the server.
 */

const iso = (date: Date | null) => (date ? date.toISOString() : '');

export function contactToRecord(row: ContactRow): Contact {
  return {
    id: row.id,
    jobId: row.jobId,
    name: row.name,
    kind: Applications.contactKinds.find((kind) => kind === row.kind) ?? 'other',
    email: row.email,
    profileUrl: row.profileUrl,
    notes: row.notes,
    lastContactedAt: iso(row.lastContactedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const contactChange = (row: ContactRow) =>
  Change.upsertChange(Applications.contactRecord, contactToRecord(row), {
    organizationId: row.organizationId,
  });
export const contactRemoval = (row: ContactRow) =>
  Change.deleteChange(Applications.contactRecord, contactToRecord(row), {
    organizationId: row.organizationId,
  });

export function findContact(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return Sql.rows(
    db,
    RowsFits.decodeContactRow,
    `SELECT * FROM jobs_contacts WHERE organization_id = ? AND id = ?`,
    [organizationId, id],
  ).pipe(Effect.map((rows) => rows[0]));
}

/** Writes a whole contact: it inserts the row, or replaces each field. */
export function saveContact(db: SyncDb.SqlDatabase, row: ContactRow) {
  return Sql.upsert(
    db,
    'jobs_contacts',
    RowsFits.decodeContactRow,
    RowsFits.encodeContactRow(row),
    ['created_at'],
  ).pipe(Effect.flatMap(storedRow('jobs_contacts')));
}

/** Deletes one contact, and returns the row it deleted, if there was one. */
export function deleteContactRow(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return Sql.rows(
    db,
    RowsFits.decodeContactRow,
    `DELETE FROM jobs_contacts WHERE organization_id = ? AND id = ? RETURNING *`,
    [organizationId, id],
  );
}

/** Contacts attached to one job, ordered deterministically. */
export function contactsOfJob(db: SyncDb.SqlDatabase, organizationId: string, jobId: string) {
  return Sql.rows(
    db,
    RowsFits.decodeContactRow,
    `SELECT * FROM jobs_contacts WHERE organization_id = ? AND job_id = ? ORDER BY created_at, id`,
    [organizationId, jobId],
  );
}

/** Deletes every contact of one job, and returns the rows it deleted. */
export function deleteContactsOfJob(db: SyncDb.SqlDatabase, organizationId: string, jobId: string) {
  return Sql.rows(
    db,
    RowsFits.decodeContactRow,
    `DELETE FROM jobs_contacts WHERE organization_id = ? AND job_id = ? RETURNING *`,
    [organizationId, jobId],
  );
}

/** Every contact of an organization, as records. A test reads it. */
export function readContacts(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    RowsFits.decodeContactRow,
    'SELECT * FROM jobs_contacts WHERE organization_id = ? ORDER BY created_at, id',
    [organizationId],
  ).pipe(Effect.map((rows) => rows.map(contactToRecord)));
}

/** Contacts for one page of job IDs, ordered oldest first. */
export function contactsForJobs(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  jobIds: ReadonlyArray<string>,
) {
  if (jobIds.length === 0) {
    return Effect.succeed([]);
  }
  return Sql.rows(
    db,
    RowsFits.decodeContactRow,
    `SELECT * FROM jobs_contacts
     WHERE organization_id = ? AND job_id IN (SELECT value FROM json_each(?))
     ORDER BY created_at, id`,
    [organizationId, SyncDb.jsonListParam(jobIds)],
  ).pipe(Effect.map((rows) => rows.map(contactToRecord)));
}

export function contactsForJobCompany(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  job: Pick<RowsJobs.JobRow, 'id' | 'companyId' | 'company'>,
) {
  if (!job.companyId && !job.company.trim()) {
    return contactsForJobs(db, organizationId, [job.id]);
  }
  const scope = job.companyId
    ? 'c.company_id = ?'
    : `c.job_id IN (
         SELECT id FROM jobs_jobs WHERE organization_id = c.organization_id
           AND lower(trim(company)) = lower(trim(?))
       )`;
  return Sql.rows(
    db,
    RowsFits.decodeContactRow,
    `SELECT c.* FROM jobs_contacts c WHERE c.organization_id = ? AND ${scope}
     ORDER BY c.created_at, c.id`,
    [organizationId, job.companyId || job.company],
  ).pipe(Effect.map((rows) => rows.map(contactToRecord)));
}
