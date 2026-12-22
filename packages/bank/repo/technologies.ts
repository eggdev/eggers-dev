import * as Bank from '@repo/bank/contract/bank';
import type { ProjectTechnology } from '@repo/bank/contract/bank';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export type TechnologyRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly projectId: string;
  readonly key: string;
  readonly name: string;
  readonly status: ProjectTechnology['status'];
  readonly source: ProjectTechnology['source'];
  readonly evidence: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type SqlTechnologyRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly project_id: string;
  readonly key: string;
  readonly name: string;
  readonly status: ProjectTechnology['status'];
  readonly source: ProjectTechnology['source'];
  readonly evidence: string;
  readonly created_at: number;
  readonly updated_at: number;
};

function decodeTechnology(row: SqlTechnologyRow): TechnologyRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    key: row.key,
    name: row.name,
    status: row.status,
    source: row.source,
    evidence: row.evidence,
    createdAt: SyncDb.fromMs(row.created_at),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

/*
 * The rows of the technologies of each project, and the records and changes
 * that leave the server. Each write names one row, so no write binds more
 * than the columns of one row.
 */

export function technologyToRecord(row: TechnologyRow): ProjectTechnology {
  return {
    id: row.id,
    projectId: row.projectId,
    key: row.key,
    name: row.name,
    status: row.status,
    source: row.source,
    evidence: row.evidence,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The change that writes a technology to each client of the organization. */
export const technologyChange = (row: TechnologyRow) =>
  Change.upsertChange(Bank.technologyRecord, technologyToRecord(row), {
    organizationId: row.organizationId,
  });

/** The change that removes a technology from each client of the organization. */
export const technologyRemoval = (row: TechnologyRow) =>
  Change.deleteChange(Bank.technologyRecord, technologyToRecord(row), {
    organizationId: row.organizationId,
  });

export function findTechnology(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlTechnologyRow>(
      `SELECT * FROM bank_project_technologies
      WHERE organization_id = ? AND id = ? LIMIT 1`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] === undefined ? undefined : decodeTechnology(rows[0]))));
}

/** Saves the row and preserves its original creation time on an update. */
export function saveTechnology(db: SyncDb.SqlDatabase, row: TechnologyRow) {
  return db
    .unsafe<SqlTechnologyRow>(
      `INSERT INTO bank_project_technologies (
        id, organization_id, project_id, key, name, status, source,
        evidence, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (organization_id, id) DO UPDATE SET
        project_id = excluded.project_id, key = excluded.key,
        name = excluded.name, status = excluded.status,
        source = excluded.source, evidence = excluded.evidence,
        updated_at = excluded.updated_at
      RETURNING *`,
      [
        row.id,
        row.organizationId,
        row.projectId,
        row.key,
        row.name,
        row.status,
        row.source,
        row.evidence,
        SyncDb.toMs(row.createdAt),
        SyncDb.toMs(row.updatedAt),
      ],
    )
    .pipe(Effect.flatMap(storedRow('bank_project_technologies')), Effect.map(decodeTechnology));
}

export function technologiesOfProject(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  projectId: string,
) {
  return db
    .unsafe<SqlTechnologyRow>(
      `SELECT * FROM bank_project_technologies
      WHERE organization_id = ? AND project_id = ?`,
      [organizationId, projectId],
    )
    .pipe(Effect.map((rows) => rows.map(decodeTechnology)));
}

export function readTechnologies(db: SyncDb.SqlDatabase, organizationId: string) {
  return db
    .unsafe<SqlTechnologyRow>(
      `SELECT * FROM bank_project_technologies
      WHERE organization_id = ?`,
      [organizationId],
    )
    .pipe(Effect.map((rows) => rows.map(decodeTechnology)));
}

export function deleteTechnologyRow(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlTechnologyRow>(
      `DELETE FROM bank_project_technologies
      WHERE organization_id = ? AND id = ? RETURNING *`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => rows.map(decodeTechnology)));
}

export function deleteTechnologiesOf(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  projectIds: ReadonlyArray<string>,
) {
  return db
    .unsafe<SqlTechnologyRow>(
      `DELETE FROM bank_project_technologies
      WHERE organization_id = ? AND project_id IN (SELECT value FROM json_each(?)) RETURNING *`,
      [organizationId, SyncDb.jsonListParam(projectIds)],
    )
    .pipe(Effect.map((rows) => rows.map(decodeTechnology)));
}
