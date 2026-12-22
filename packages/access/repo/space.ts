import * as Access from '@repo/access/contract/access';
import type { Space } from '@repo/access/contract/access';
import * as Change from '@repo/sync/contract/change';
import * as Database from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export type SpaceRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type RawSpaceRow = {
  readonly id: unknown;
  readonly organization_id: unknown;
  readonly name: unknown;
  readonly created_at: unknown;
  readonly updated_at: unknown;
};

function mapSpaceRow(row: RawSpaceRow): SpaceRow {
  return {
    id: Database.asString(row.id),
    organizationId: Database.asString(row.organization_id),
    name: Database.asString(row.name),
    createdAt: Database.fromMs(row.created_at),
    updatedAt: Database.fromMs(row.updated_at),
  };
}

export function toRecord(row: SpaceRow): Space {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toRow(record: Space, organizationId: string): SpaceRow {
  return {
    id: record.id,
    organizationId,
    name: record.name,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

export function spaceChange(row: SpaceRow) {
  return Change.upsertChange(Access.spaceRecord, toRecord(row), {
    organizationId: row.organizationId,
  });
}

export function findSpace(
  db: SqlDatabase,
  organizationId: string,
  id: string,
): Effect.Effect<SpaceRow | undefined, unknown> {
  return db
    .unsafe<RawSpaceRow>(
      `SELECT id, organization_id, name, created_at, updated_at FROM spaces
       WHERE id = ? AND organization_id = ? LIMIT 1`,
      [id, organizationId],
    )
    .pipe(Effect.map((rows) => (rows[0] ? mapSpaceRow(rows[0]) : undefined)));
}

export function insertSpace(db: SqlDatabase, row: SpaceRow) {
  return db
    .unsafe<RawSpaceRow>(
      `INSERT INTO spaces (id, organization_id, name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       RETURNING id, organization_id, name, created_at, updated_at`,
      [
        row.id,
        row.organizationId,
        row.name,
        Database.toMs(row.createdAt),
        Database.toMs(row.updatedAt),
      ],
    )
    .pipe(
      Effect.map((rows) => rows.map(mapSpaceRow)),
      Effect.flatMap(storedRow('spaces')),
    );
}
