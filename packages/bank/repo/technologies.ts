import { technologyRecord } from '@repo/bank/contract/bank';
import type { ProjectTechnology } from '@repo/bank/contract/bank';
import { bankProjectTechnologies } from '@repo/bank/repo/schema';
import type { TechnologyRow } from '@repo/bank/repo/schema';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import { inJson } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
import { Effect } from 'effect';

/*
 * The rows of the technologies of each project, and the records and changes
 * that leave the server. Each write names one row, so no write binds more
 * than the columns of one row.
 */

const table = bankProjectTechnologies;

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
  upsertChange(technologyRecord, technologyToRecord(row), { organizationId: row.organizationId });

/** The change that removes a technology from each client of the organization. */
export const technologyRemoval = (row: TechnologyRow) =>
  deleteChange(technologyRecord, technologyToRecord(row), { organizationId: row.organizationId });

export function findTechnology(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(table)
    .where(and(eq(table.organizationId, organizationId), eq(table.id, id)))
    .pipe(Effect.map((rows) => rows[0]));
}

/** Each technology of one project, in every state. */
export function technologiesOfProject(
  db: DrizzleDatabase,
  organizationId: string,
  projectId: string,
) {
  return db
    .select()
    .from(table)
    .where(and(eq(table.organizationId, organizationId), eq(table.projectId, projectId)));
}

/** Each technology of an organization, in every state. */
export function readTechnologies(db: DrizzleDatabase, organizationId: string) {
  return db.select().from(table).where(eq(table.organizationId, organizationId));
}

/** Writes one whole technology: it inserts the row, or replaces each field. */
export function saveTechnology(db: DrizzleDatabase, row: TechnologyRow) {
  const { id: _id, organizationId: _organizationId, createdAt: _createdAt, ...fields } = row;
  return db
    .insert(table)
    .values(row)
    .onConflictDoUpdate({ target: [table.organizationId, table.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(table))));
}

/** Deletes one technology, and returns the row it deleted, if there was one. */
export function deleteTechnologyRow(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .delete(table)
    .where(and(eq(table.organizationId, organizationId), eq(table.id, id)))
    .returning();
}

/** Deletes each technology of these projects, and returns the rows it deleted. */
export function deleteTechnologiesOf(
  db: DrizzleDatabase,
  organizationId: string,
  projectIds: ReadonlyArray<string>,
) {
  if (projectIds.length === 0) {
    return Effect.succeed<Array<TechnologyRow>>([]);
  }
  return db
    .delete(table)
    .where(and(eq(table.organizationId, organizationId), inJson(table.projectId, projectIds)))
    .returning();
}
