import { factSourceOf } from '@repo/bank/contract/agent-stats';
import { factRecord, projectRecord, roleRecord } from '@repo/bank/contract/bank';
import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { roleKindOf } from '@repo/bank/contract/role-kind';
import {
  certificationToRecord,
  educationToRecord,
  readCertifications,
  readEducation,
} from '@repo/bank/repo/credentials';
import { bankFacts, bankProjects, bankRoles } from '@repo/bank/repo/schema';
import type { FactRow, ProjectRow, RoleRow } from '@repo/bank/repo/schema';
import { readTechnologies, technologyToRecord } from '@repo/bank/repo/technologies';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import { inJson } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
import { Effect } from 'effect';

/*
 * The rows of the bank, and the records and changes that leave the server.
 * The table shapes stay inside this package.
 */

export function roleToRecord(row: RoleRow): Role {
  return {
    id: row.id,
    kind: row.kind,
    employer: row.employer,
    website: row.website,
    title: row.title,
    standardTitle: row.standardTitle,
    location: row.location,
    legalName: row.legalName,
    resumeRole: row.resumeRole,
    start: row.start,
    end: row.end,
    private: row.private,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function roleToRow(record: Role, organizationId: string): RoleRow {
  return {
    ...record,
    kind: roleKindOf(record),
    website: record.website ?? '',
    standardTitle: record.standardTitle ?? '',
    location: record.location ?? '',
    legalName: record.legalName ?? '',
    resumeRole: record.resumeRole ?? '',
    organizationId,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

export function projectToRecord(row: ProjectRow): Project {
  return {
    id: row.id,
    roleId: row.roleId,
    name: row.name,
    context: row.context,
    action: row.action,
    result: row.result,
    learning: row.learning,
    teamSize: row.teamSize,
    partners: row.partners,
    reach: row.reach,
    active: row.active,
    private: row.private,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function projectToRow(record: Project, organizationId: string): ProjectRow {
  return {
    ...record,
    teamSize: record.teamSize ?? '',
    partners: record.partners ?? '',
    reach: record.reach ?? '',
    active: record.active ?? false,
    organizationId,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

export function factToRecord(row: FactRow): Fact {
  return {
    id: row.id,
    projectId: row.projectId,
    text: row.text,
    source: row.source,
    tier: row.tier,
    private: row.private,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function factToRow(record: Fact, organizationId: string): FactRow {
  return {
    ...record,
    source: factSourceOf(record),
    tier: record.tier ?? '',
    organizationId,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

/** The change that writes a role to each client of the organization. */
export const roleChange = (row: RoleRow) =>
  upsertChange(roleRecord, roleToRecord(row), { organizationId: row.organizationId });
export const projectChange = (row: ProjectRow) =>
  upsertChange(projectRecord, projectToRecord(row), { organizationId: row.organizationId });
export const factChange = (row: FactRow) =>
  upsertChange(factRecord, factToRecord(row), { organizationId: row.organizationId });

/** The change that removes a role from each client of the organization. */
export const roleRemoval = (row: RoleRow) =>
  deleteChange(roleRecord, roleToRecord(row), { organizationId: row.organizationId });
export const projectRemoval = (row: ProjectRow) =>
  deleteChange(projectRecord, projectToRecord(row), { organizationId: row.organizationId });
export const factRemoval = (row: FactRow) =>
  deleteChange(factRecord, factToRecord(row), { organizationId: row.organizationId });

const first = <A>(rows: ReadonlyArray<A>) => rows[0];

export function findRole(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(bankRoles)
    .where(and(eq(bankRoles.organizationId, organizationId), eq(bankRoles.id, id)))
    .pipe(Effect.map(first));
}

export function findProject(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(bankProjects)
    .where(and(eq(bankProjects.organizationId, organizationId), eq(bankProjects.id, id)))
    .pipe(Effect.map(first));
}

export function findFact(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(bankFacts)
    .where(and(eq(bankFacts.organizationId, organizationId), eq(bankFacts.id, id)))
    .pipe(Effect.map(first));
}

/** Writes a whole role: it inserts the row, or replaces each field. */
export function saveRole(db: DrizzleDatabase, row: RoleRow) {
  const { id: _id, organizationId: _organizationId, createdAt: _createdAt, ...fields } = row;
  return db
    .insert(bankRoles)
    .values(row)
    .onConflictDoUpdate({ target: [bankRoles.organizationId, bankRoles.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(bankRoles))));
}

/** Writes a whole project: it inserts the row, or replaces each field. */
export function saveProject(db: DrizzleDatabase, row: ProjectRow) {
  const { id: _id, organizationId: _organizationId, createdAt: _createdAt, ...fields } = row;
  return db
    .insert(bankProjects)
    .values(row)
    .onConflictDoUpdate({ target: [bankProjects.organizationId, bankProjects.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(bankProjects))));
}

/** Writes a whole fact: it inserts the row, or replaces each field. */
export function saveFact(db: DrizzleDatabase, row: FactRow) {
  const { id: _id, organizationId: _organizationId, createdAt: _createdAt, ...fields } = row;
  return db
    .insert(bankFacts)
    .values(row)
    .onConflictDoUpdate({ target: [bankFacts.organizationId, bankFacts.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(bankFacts))));
}

/** Deletes the roles with these IDs, and returns the rows it deleted. */
export function deleteRoles(
  db: DrizzleDatabase,
  organizationId: string,
  ids: ReadonlyArray<string>,
) {
  if (ids.length === 0) {
    return Effect.succeed<Array<RoleRow>>([]);
  }
  return db
    .delete(bankRoles)
    .where(and(eq(bankRoles.organizationId, organizationId), inJson(bankRoles.id, ids)))
    .returning();
}

/** Deletes the projects with these IDs, and returns the rows it deleted. */
export function deleteProjects(
  db: DrizzleDatabase,
  organizationId: string,
  ids: ReadonlyArray<string>,
) {
  if (ids.length === 0) {
    return Effect.succeed<Array<ProjectRow>>([]);
  }
  return db
    .delete(bankProjects)
    .where(and(eq(bankProjects.organizationId, organizationId), inJson(bankProjects.id, ids)))
    .returning();
}

/** Deletes each fact of these projects, and returns the rows it deleted. */
export function deleteFactsOf(
  db: DrizzleDatabase,
  organizationId: string,
  projectIds: ReadonlyArray<string>,
) {
  if (projectIds.length === 0) {
    return Effect.succeed<Array<FactRow>>([]);
  }
  return db
    .delete(bankFacts)
    .where(
      and(eq(bankFacts.organizationId, organizationId), inJson(bankFacts.projectId, projectIds)),
    )
    .returning();
}

/** Deletes one fact, and returns the row it deleted, if there was one. */
export function deleteFactRow(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .delete(bankFacts)
    .where(and(eq(bankFacts.organizationId, organizationId), eq(bankFacts.id, id)))
    .returning();
}

/** The IDs of the projects of a role. */
export function projectIdsOf(db: DrizzleDatabase, organizationId: string, roleId: string) {
  return db
    .select({ id: bankProjects.id })
    .from(bankProjects)
    .where(and(eq(bankProjects.organizationId, organizationId), eq(bankProjects.roleId, roleId)))
    .pipe(Effect.map((rows) => rows.map((row) => row.id)));
}

/** The facts of one project. */
export function factsOfProject(db: DrizzleDatabase, organizationId: string, projectId: string) {
  return db
    .select()
    .from(bankFacts)
    .where(and(eq(bankFacts.organizationId, organizationId), eq(bankFacts.projectId, projectId)));
}

/** Every role, project, fact, technology, school and certification of an organization, as records. */
export function readBank(db: DrizzleDatabase, organizationId: string) {
  return Effect.all({
    roles: db.select().from(bankRoles).where(eq(bankRoles.organizationId, organizationId)),
    projects: db.select().from(bankProjects).where(eq(bankProjects.organizationId, organizationId)),
    facts: db.select().from(bankFacts).where(eq(bankFacts.organizationId, organizationId)),
    technologies: readTechnologies(db, organizationId),
    education: readEducation(db, organizationId),
    certifications: readCertifications(db, organizationId),
  }).pipe(
    Effect.map(({ roles, projects, facts, technologies, education, certifications }) => ({
      roles: roles.map(roleToRecord),
      projects: projects.map(projectToRecord),
      facts: facts.map(factToRecord),
      technologies: technologies.map(technologyToRecord),
      education: education.map(educationToRecord),
      certifications: certifications.map(certificationToRecord),
    })),
  );
}
