import { certificationRecord, educationRecord } from '@repo/bank/contract/credentials';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import { bankCertifications, bankEducation } from '@repo/bank/repo/schema';
import type { CertificationRow, EducationRow } from '@repo/bank/repo/schema';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
import { Effect } from 'effect';

/*
 * The rows of the owner's schools and certifications, and the records and
 * changes that leave the server.
 */

export function educationToRecord(row: EducationRow): Education {
  return {
    id: row.id,
    school: row.school,
    degree: row.degree,
    field: row.field,
    start: row.start,
    end: row.end,
    honors: row.honors,
    private: row.private,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function educationToRow(record: Education, organizationId: string): EducationRow {
  return {
    ...record,
    organizationId,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

export function certificationToRecord(row: CertificationRow): Certification {
  return {
    id: row.id,
    name: row.name,
    issuer: row.issuer,
    year: row.year,
    expires: row.expires,
    link: row.link,
    private: row.private,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function certificationToRow(
  record: Certification,
  organizationId: string,
): CertificationRow {
  return {
    ...record,
    organizationId,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

export const educationChange = (row: EducationRow) =>
  upsertChange(educationRecord, educationToRecord(row), { organizationId: row.organizationId });
export const educationRemoval = (row: EducationRow) =>
  deleteChange(educationRecord, educationToRecord(row), { organizationId: row.organizationId });
export const certificationChange = (row: CertificationRow) =>
  upsertChange(certificationRecord, certificationToRecord(row), {
    organizationId: row.organizationId,
  });
export const certificationRemoval = (row: CertificationRow) =>
  deleteChange(certificationRecord, certificationToRecord(row), {
    organizationId: row.organizationId,
  });

export function findEducation(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(bankEducation)
    .where(and(eq(bankEducation.organizationId, organizationId), eq(bankEducation.id, id)))
    .pipe(Effect.map((rows) => rows[0]));
}

export function findCertification(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(bankCertifications)
    .where(
      and(eq(bankCertifications.organizationId, organizationId), eq(bankCertifications.id, id)),
    )
    .pipe(Effect.map((rows) => rows[0]));
}

export function readEducation(db: DrizzleDatabase, organizationId: string) {
  return db.select().from(bankEducation).where(eq(bankEducation.organizationId, organizationId));
}

export function readCertifications(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(bankCertifications)
    .where(eq(bankCertifications.organizationId, organizationId));
}

/** Writes a whole school: it inserts the row, or replaces each field. */
export function saveEducation(db: DrizzleDatabase, row: EducationRow) {
  const { id: _id, organizationId: _organizationId, createdAt: _createdAt, ...fields } = row;
  return db
    .insert(bankEducation)
    .values(row)
    .onConflictDoUpdate({ target: [bankEducation.organizationId, bankEducation.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(bankEducation))));
}

/** Writes a whole certification: it inserts the row, or replaces each field. */
export function saveCertification(db: DrizzleDatabase, row: CertificationRow) {
  const { id: _id, organizationId: _organizationId, createdAt: _createdAt, ...fields } = row;
  return db
    .insert(bankCertifications)
    .values(row)
    .onConflictDoUpdate({
      target: [bankCertifications.organizationId, bankCertifications.id],
      set: fields,
    })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(bankCertifications))));
}

/** Deletes one school, and returns the row it deleted, if there was one. */
export function deleteEducationRow(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .delete(bankEducation)
    .where(and(eq(bankEducation.organizationId, organizationId), eq(bankEducation.id, id)))
    .returning();
}

/** Deletes one certification, and returns the row it deleted, if there was one. */
export function deleteCertificationRow(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .delete(bankCertifications)
    .where(
      and(eq(bankCertifications.organizationId, organizationId), eq(bankCertifications.id, id)),
    )
    .returning();
}
