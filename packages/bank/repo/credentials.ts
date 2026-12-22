import * as Credentials from '@repo/bank/contract/credentials';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export type EducationRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly school: string;
  readonly degree: string;
  readonly field: string;
  readonly start: string;
  readonly end: string;
  readonly honors: string;
  readonly private: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type SqlEducationRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly school: string;
  readonly degree: string;
  readonly field: string;
  readonly start: string;
  readonly end: string;
  readonly honors: string;
  readonly is_private: number;
  readonly created_at: number;
  readonly updated_at: number;
};

function decodeEducation(row: SqlEducationRow): EducationRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    school: row.school,
    degree: row.degree,
    field: row.field,
    start: row.start,
    end: row.end,
    honors: row.honors,
    private: SyncDb.fromIntBool(row.is_private),
    createdAt: SyncDb.fromMs(row.created_at),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export type CertificationRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly issuer: string;
  readonly year: string;
  readonly expires: string;
  readonly link: string;
  readonly private: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type SqlCertificationRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly name: string;
  readonly issuer: string;
  readonly year: string;
  readonly expires: string;
  readonly link: string;
  readonly is_private: number;
  readonly created_at: number;
  readonly updated_at: number;
};

function decodeCertification(row: SqlCertificationRow): CertificationRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    issuer: row.issuer,
    year: row.year,
    expires: row.expires,
    link: row.link,
    private: SyncDb.fromIntBool(row.is_private),
    createdAt: SyncDb.fromMs(row.created_at),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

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
  Change.upsertChange(Credentials.educationRecord, educationToRecord(row), {
    organizationId: row.organizationId,
  });
export const educationRemoval = (row: EducationRow) =>
  Change.deleteChange(Credentials.educationRecord, educationToRecord(row), {
    organizationId: row.organizationId,
  });
export const certificationChange = (row: CertificationRow) =>
  Change.upsertChange(Credentials.certificationRecord, certificationToRecord(row), {
    organizationId: row.organizationId,
  });
export const certificationRemoval = (row: CertificationRow) =>
  Change.deleteChange(Credentials.certificationRecord, certificationToRecord(row), {
    organizationId: row.organizationId,
  });

export function findEducation(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlEducationRow>(
      `SELECT * FROM bank_education
      WHERE organization_id = ? AND id = ? LIMIT 1`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] === undefined ? undefined : decodeEducation(rows[0]))));
}

/** Saves the row and preserves its original creation time on an update. */
export function saveEducation(db: SyncDb.SqlDatabase, row: EducationRow) {
  return db
    .unsafe<SqlEducationRow>(
      `INSERT INTO bank_education (
        id, organization_id, school, degree, field, start, end,
        honors, is_private, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (organization_id, id) DO UPDATE SET
        school = excluded.school, degree = excluded.degree,
        field = excluded.field, start = excluded.start,
        end = excluded.end, honors = excluded.honors,
        is_private = excluded.is_private, updated_at = excluded.updated_at
      RETURNING *`,
      [
        row.id,
        row.organizationId,
        row.school,
        row.degree,
        row.field,
        row.start,
        row.end,
        row.honors,
        SyncDb.toIntBool(row.private),
        SyncDb.toMs(row.createdAt),
        SyncDb.toMs(row.updatedAt),
      ],
    )
    .pipe(Effect.flatMap(storedRow('bank_education')), Effect.map(decodeEducation));
}

export function findCertification(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlCertificationRow>(
      `SELECT * FROM bank_certifications
      WHERE organization_id = ? AND id = ? LIMIT 1`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] === undefined ? undefined : decodeCertification(rows[0]))));
}

/** Saves the row and preserves its original creation time on an update. */
export function saveCertification(db: SyncDb.SqlDatabase, row: CertificationRow) {
  return db
    .unsafe<SqlCertificationRow>(
      `INSERT INTO bank_certifications (
        id, organization_id, name, issuer, year, expires, link,
        is_private, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (organization_id, id) DO UPDATE SET
        name = excluded.name, issuer = excluded.issuer,
        year = excluded.year, expires = excluded.expires,
        link = excluded.link, is_private = excluded.is_private,
        updated_at = excluded.updated_at
      RETURNING *`,
      [
        row.id,
        row.organizationId,
        row.name,
        row.issuer,
        row.year,
        row.expires,
        row.link,
        SyncDb.toIntBool(row.private),
        SyncDb.toMs(row.createdAt),
        SyncDb.toMs(row.updatedAt),
      ],
    )
    .pipe(Effect.flatMap(storedRow('bank_certifications')), Effect.map(decodeCertification));
}

export function readEducation(db: SyncDb.SqlDatabase, organizationId: string) {
  return db
    .unsafe<SqlEducationRow>(
      `SELECT * FROM bank_education
      WHERE organization_id = ?`,
      [organizationId],
    )
    .pipe(Effect.map((rows) => rows.map(decodeEducation)));
}

export function readCertifications(db: SyncDb.SqlDatabase, organizationId: string) {
  return db
    .unsafe<SqlCertificationRow>(
      `SELECT * FROM bank_certifications
      WHERE organization_id = ?`,
      [organizationId],
    )
    .pipe(Effect.map((rows) => rows.map(decodeCertification)));
}

export function deleteEducationRow(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlEducationRow>(
      `DELETE FROM bank_education
      WHERE organization_id = ? AND id = ? RETURNING *`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => rows.map(decodeEducation)));
}

export function deleteCertificationRow(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlCertificationRow>(
      `DELETE FROM bank_certifications
      WHERE organization_id = ? AND id = ? RETURNING *`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => rows.map(decodeCertification)));
}
