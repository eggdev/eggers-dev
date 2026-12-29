import * as Contract from '@repo/references/contract/references';
import type { Reference } from '@repo/references/contract/references';
import type { ReferenceRow } from '@repo/references/repo/schema';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

type RawReferenceRow = {
  readonly organization_id: string;
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly employer: string;
  readonly email: string;
  readonly sort_order: number;
  readonly created_at: number;
  readonly updated_at: number;
};

function decodeReference(raw: RawReferenceRow): ReferenceRow {
  return {
    organizationId: String(raw.organization_id),
    id: String(raw.id),
    name: String(raw.name),
    title: String(raw.title),
    employer: String(raw.employer),
    email: String(raw.email),
    sortOrder: SyncDb.asNumber(raw.sort_order),
    createdAt: new Date(SyncDb.asNumber(raw.created_at)),
    updatedAt: new Date(SyncDb.asNumber(raw.updated_at)),
  };
}

/** Owner record shape synced to the organization group. */
export function toRecord(row: ReferenceRow): Reference {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    employer: row.employer,
    email: row.email,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Sync upsert change for one reference row. */
export function toChange(row: ReferenceRow) {
  return Change.upsertChange(Contract.referenceRecord, toRecord(row), {
    organizationId: row.organizationId,
  });
}

/** Sync delete change for one reference row. */
export function toDeleteChange(row: ReferenceRow) {
  return Change.deleteChange(Contract.referenceRecord, toRecord(row), {
    organizationId: row.organizationId,
  });
}

/** Lists all work references for one organization, ordered by sortOrder then creation time. */
export function listReferences(db: SyncDb.SqlDatabase, organizationId: string) {
  return db
    .unsafe<RawReferenceRow>(
      `SELECT organization_id, id, name, title, employer, email, sort_order, created_at, updated_at
       FROM references_references
       WHERE organization_id = ?
       ORDER BY sort_order ASC, created_at ASC, id ASC`,
      [organizationId],
    )
    .pipe(Effect.map((rows) => rows.map(decodeReference)));
}

/** Finds one reference by ID within an organization. */
export function findReference(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<RawReferenceRow>(
      `SELECT organization_id, id, name, title, employer, email, sort_order, created_at, updated_at
       FROM references_references
       WHERE organization_id = ? AND id = ?
       LIMIT 1`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] ? decodeReference(rows[0]) : null)));
}

/** Upserts one reference row. */
export function saveReference(db: SyncDb.SqlDatabase, row: ReferenceRow) {
  return db
    .unsafe<RawReferenceRow>(
      `INSERT INTO references_references
         (organization_id, id, name, title, employer, email, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (organization_id, id) DO UPDATE SET
         name = excluded.name,
         title = excluded.title,
         employer = excluded.employer,
         email = excluded.email,
         sort_order = excluded.sort_order,
         updated_at = excluded.updated_at
       RETURNING organization_id, id, name, title, employer, email, sort_order, created_at, updated_at`,
      [
        row.organizationId,
        row.id,
        row.name,
        row.title,
        row.employer,
        row.email,
        Math.trunc(row.sortOrder),
        row.createdAt.getTime(),
        row.updatedAt.getTime(),
      ],
    )
    .pipe(Effect.map((rows) => (rows[0] ? decodeReference(rows[0]) : row)));
}

/** Deletes one reference row by ID within an organization. */
export function deleteReference(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe('DELETE FROM references_references WHERE organization_id = ? AND id = ?', [
      organizationId,
      id,
    ])
    .pipe(Effect.asVoid);
}
