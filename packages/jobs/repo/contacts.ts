import { contactKinds, contactRecord } from '@repo/jobs/contract/applications';
import type { Contact } from '@repo/jobs/contract/applications';
import { jobsContacts } from '@repo/jobs/repo/schema';
import type { ContactRow } from '@repo/jobs/repo/schema';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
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
    kind: contactKinds.find((kind) => kind === row.kind) ?? 'other',
    email: row.email,
    profileUrl: row.profileUrl,
    notes: row.notes,
    lastContactedAt: iso(row.lastContactedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const contactChange = (row: ContactRow) =>
  upsertChange(contactRecord, contactToRecord(row), { organizationId: row.organizationId });
export const contactRemoval = (row: ContactRow) =>
  deleteChange(contactRecord, contactToRecord(row), { organizationId: row.organizationId });

export function findContact(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(jobsContacts)
    .where(and(eq(jobsContacts.organizationId, organizationId), eq(jobsContacts.id, id)))
    .pipe(Effect.map((rows) => rows[0]));
}

/** Writes a whole contact: it inserts the row, or replaces each field. */
export function saveContact(db: DrizzleDatabase, row: ContactRow) {
  const { id: _id, organizationId: _organizationId, createdAt: _createdAt, ...fields } = row;
  return db
    .insert(jobsContacts)
    .values(row)
    .onConflictDoUpdate({ target: [jobsContacts.organizationId, jobsContacts.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsContacts))));
}

/** Deletes one contact, and returns the row it deleted, if there was one. */
export function deleteContactRow(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .delete(jobsContacts)
    .where(and(eq(jobsContacts.organizationId, organizationId), eq(jobsContacts.id, id)))
    .returning();
}

/** Contacts attached to one job, ordered deterministically. */
export function contactsOfJob(db: DrizzleDatabase, organizationId: string, jobId: string) {
  return db
    .select()
    .from(jobsContacts)
    .where(and(eq(jobsContacts.organizationId, organizationId), eq(jobsContacts.jobId, jobId)))
    .orderBy(jobsContacts.createdAt, jobsContacts.id);
}

/** Deletes every contact of one job, and returns the rows it deleted. */
export function deleteContactsOfJob(db: DrizzleDatabase, organizationId: string, jobId: string) {
  return db
    .delete(jobsContacts)
    .where(and(eq(jobsContacts.organizationId, organizationId), eq(jobsContacts.jobId, jobId)))
    .returning();
}

/** Every contact of an organization, as records. A test reads it. */
export function readContacts(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsContacts)
    .where(eq(jobsContacts.organizationId, organizationId))
    .orderBy(jobsContacts.createdAt, jobsContacts.id)
    .pipe(Effect.map((rows) => rows.map(contactToRecord)));
}
