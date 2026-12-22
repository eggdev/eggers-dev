import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as Bank from '@repo/bank/contract/bank';
import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as CredentialRepo from '@repo/bank/repo/credentials';
import * as TechnologyRepo from '@repo/bank/repo/technologies';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export type RoleRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly kind: NonNullable<Role['kind']>;
  readonly employer: string;
  readonly website: string;
  readonly title: string;
  readonly standardTitle: string;
  readonly location: string;
  readonly legalName: string;
  readonly resumeRole: NonNullable<Role['resumeRole']>;
  readonly start: string;
  readonly end: string;
  readonly private: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type SqlRoleRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly kind: NonNullable<Role['kind']>;
  readonly employer: string;
  readonly website: string;
  readonly title: string;
  readonly standard_title: string;
  readonly location: string;
  readonly legal_name: string;
  readonly resume_role: NonNullable<Role['resumeRole']>;
  readonly start: string;
  readonly end: string;
  readonly is_private: number;
  readonly created_at: number;
  readonly updated_at: number;
};

function decodeRole(row: SqlRoleRow): RoleRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    kind: row.kind,
    employer: row.employer,
    website: row.website,
    title: row.title,
    standardTitle: row.standard_title,
    location: row.location,
    legalName: row.legal_name,
    resumeRole: row.resume_role,
    start: row.start,
    end: row.end,
    private: SyncDb.fromIntBool(row.is_private),
    createdAt: SyncDb.fromMs(row.created_at),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export type ProjectRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly roleId: string;
  readonly name: string;
  readonly context: string;
  readonly action: string;
  readonly result: string;
  readonly learning: string;
  readonly teamSize: string;
  readonly partners: string;
  readonly reach: string;
  readonly active: boolean;
  readonly private: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type SqlProjectRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly role_id: string;
  readonly name: string;
  readonly context: string;
  readonly action: string;
  readonly result: string;
  readonly learning: string;
  readonly team_size: string;
  readonly partners: string;
  readonly reach: string;
  readonly is_active: number;
  readonly is_private: number;
  readonly created_at: number;
  readonly updated_at: number;
};

function decodeProject(row: SqlProjectRow): ProjectRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    roleId: row.role_id,
    name: row.name,
    context: row.context,
    action: row.action,
    result: row.result,
    learning: row.learning,
    teamSize: row.team_size,
    partners: row.partners,
    reach: row.reach,
    active: SyncDb.fromIntBool(row.is_active),
    private: SyncDb.fromIntBool(row.is_private),
    createdAt: SyncDb.fromMs(row.created_at),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

export type FactRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly projectId: string;
  readonly text: string;
  readonly source: NonNullable<Fact['source']>;
  readonly tier: NonNullable<Fact['tier']>;
  readonly private: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

type SqlFactRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly project_id: string;
  readonly text: string;
  readonly source: NonNullable<Fact['source']>;
  readonly tier: NonNullable<Fact['tier']>;
  readonly is_private: number;
  readonly created_at: number;
  readonly updated_at: number;
};

function decodeFact(row: SqlFactRow): FactRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    text: row.text,
    source: row.source,
    tier: row.tier,
    private: SyncDb.fromIntBool(row.is_private),
    createdAt: SyncDb.fromMs(row.created_at),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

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
    kind: RoleKind.roleKindOf(record),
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
    source: AgentStats.factSourceOf(record),
    tier: record.tier ?? '',
    organizationId,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

/** The change that writes a role to each client of the organization. */
export const roleChange = (row: RoleRow) =>
  Change.upsertChange(Bank.roleRecord, roleToRecord(row), { organizationId: row.organizationId });
export const projectChange = (row: ProjectRow) =>
  Change.upsertChange(Bank.projectRecord, projectToRecord(row), {
    organizationId: row.organizationId,
  });
export const factChange = (row: FactRow) =>
  Change.upsertChange(Bank.factRecord, factToRecord(row), { organizationId: row.organizationId });

/** The change that removes a role from each client of the organization. */
export const roleRemoval = (row: RoleRow) =>
  Change.deleteChange(Bank.roleRecord, roleToRecord(row), { organizationId: row.organizationId });
export const projectRemoval = (row: ProjectRow) =>
  Change.deleteChange(Bank.projectRecord, projectToRecord(row), {
    organizationId: row.organizationId,
  });
export const factRemoval = (row: FactRow) =>
  Change.deleteChange(Bank.factRecord, factToRecord(row), { organizationId: row.organizationId });

export function findRole(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlRoleRow>(
      `SELECT * FROM bank_roles
      WHERE organization_id = ? AND id = ? LIMIT 1`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] === undefined ? undefined : decodeRole(rows[0]))));
}

/** Saves the row and preserves its original creation time on an update. */
export function saveRole(db: SyncDb.SqlDatabase, row: RoleRow) {
  return db
    .unsafe<SqlRoleRow>(
      `INSERT INTO bank_roles (
        id, organization_id, kind, employer, website, title, standard_title,
        location, legal_name, resume_role, start, end, is_private, created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (organization_id, id) DO UPDATE SET
        kind = excluded.kind, employer = excluded.employer,
        website = excluded.website, title = excluded.title,
        standard_title = excluded.standard_title, location = excluded.location,
        legal_name = excluded.legal_name, resume_role = excluded.resume_role,
        start = excluded.start, end = excluded.end,
        is_private = excluded.is_private, updated_at = excluded.updated_at
      RETURNING *`,
      [
        row.id,
        row.organizationId,
        row.kind,
        row.employer,
        row.website,
        row.title,
        row.standardTitle,
        row.location,
        row.legalName,
        row.resumeRole,
        row.start,
        row.end,
        SyncDb.toIntBool(row.private),
        SyncDb.toMs(row.createdAt),
        SyncDb.toMs(row.updatedAt),
      ],
    )
    .pipe(Effect.flatMap(storedRow('bank_roles')), Effect.map(decodeRole));
}

export function findProject(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlProjectRow>(
      `SELECT * FROM bank_projects
      WHERE organization_id = ? AND id = ? LIMIT 1`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] === undefined ? undefined : decodeProject(rows[0]))));
}

export function saveProject(db: SyncDb.SqlDatabase, row: ProjectRow) {
  return db
    .unsafe<SqlProjectRow>(
      `INSERT INTO bank_projects (
        id, organization_id, role_id, name, context, action, result,
        learning, team_size, partners, reach, is_active, is_private, created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (organization_id, id) DO UPDATE SET
        role_id = excluded.role_id, name = excluded.name,
        context = excluded.context, action = excluded.action,
        result = excluded.result, learning = excluded.learning,
        team_size = excluded.team_size, partners = excluded.partners,
        reach = excluded.reach, is_active = excluded.is_active,
        is_private = excluded.is_private, updated_at = excluded.updated_at
      RETURNING *`,
      [
        row.id,
        row.organizationId,
        row.roleId,
        row.name,
        row.context,
        row.action,
        row.result,
        row.learning,
        row.teamSize,
        row.partners,
        row.reach,
        SyncDb.toIntBool(row.active),
        SyncDb.toIntBool(row.private),
        SyncDb.toMs(row.createdAt),
        SyncDb.toMs(row.updatedAt),
      ],
    )
    .pipe(Effect.flatMap(storedRow('bank_projects')), Effect.map(decodeProject));
}

export function findFact(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlFactRow>(
      `SELECT * FROM bank_facts
      WHERE organization_id = ? AND id = ? LIMIT 1`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] === undefined ? undefined : decodeFact(rows[0]))));
}

export function saveFact(db: SyncDb.SqlDatabase, row: FactRow) {
  return db
    .unsafe<SqlFactRow>(
      `INSERT INTO bank_facts (
        id, organization_id, project_id, text, source, tier, is_private,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (organization_id, id) DO UPDATE SET
        project_id = excluded.project_id, text = excluded.text,
        source = excluded.source, tier = excluded.tier,
        is_private = excluded.is_private, updated_at = excluded.updated_at
      RETURNING *`,
      [
        row.id,
        row.organizationId,
        row.projectId,
        row.text,
        row.source,
        row.tier,
        SyncDb.toIntBool(row.private),
        SyncDb.toMs(row.createdAt),
        SyncDb.toMs(row.updatedAt),
      ],
    )
    .pipe(Effect.flatMap(storedRow('bank_facts')), Effect.map(decodeFact));
}

export function deleteRoles(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  ids: ReadonlyArray<string>,
) {
  return db
    .unsafe<SqlRoleRow>(
      `DELETE FROM bank_roles
      WHERE organization_id = ? AND id IN (SELECT value FROM json_each(?)) RETURNING *`,
      [organizationId, SyncDb.jsonListParam(ids)],
    )
    .pipe(Effect.map((rows) => rows.map(decodeRole)));
}

export function deleteProjects(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  ids: ReadonlyArray<string>,
) {
  return db
    .unsafe<SqlProjectRow>(
      `DELETE FROM bank_projects
      WHERE organization_id = ? AND id IN (SELECT value FROM json_each(?)) RETURNING *`,
      [organizationId, SyncDb.jsonListParam(ids)],
    )
    .pipe(Effect.map((rows) => rows.map(decodeProject)));
}

export function deleteFactsOf(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  projectIds: ReadonlyArray<string>,
) {
  return db
    .unsafe<SqlFactRow>(
      `DELETE FROM bank_facts
      WHERE organization_id = ? AND project_id IN (SELECT value FROM json_each(?)) RETURNING *`,
      [organizationId, SyncDb.jsonListParam(projectIds)],
    )
    .pipe(Effect.map((rows) => rows.map(decodeFact)));
}

export function deleteFactRow(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlFactRow>(
      `DELETE FROM bank_facts
      WHERE organization_id = ? AND id = ? RETURNING *`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => rows.map(decodeFact)));
}

export function projectIdsOf(db: SyncDb.SqlDatabase, organizationId: string, roleId: string) {
  return db
    .unsafe<{ readonly id: string }>(
      `SELECT id FROM bank_projects WHERE organization_id = ? AND role_id = ?`,
      [organizationId, roleId],
    )
    .pipe(Effect.map((rows) => rows.map((row) => row.id)));
}

export function factsOfProject(db: SyncDb.SqlDatabase, organizationId: string, projectId: string) {
  return db
    .unsafe<SqlFactRow>(
      `SELECT * FROM bank_facts
      WHERE organization_id = ? AND project_id = ?`,
      [organizationId, projectId],
    )
    .pipe(Effect.map((rows) => rows.map(decodeFact)));
}

/** Every role, project, fact, technology, school and certification of an organization, as records. */
export function readBank(db: SyncDb.SqlDatabase, organizationId: string) {
  return Effect.all({
    roles: db
      .unsafe<SqlRoleRow>(`SELECT * FROM bank_roles WHERE organization_id = ?`, [organizationId])
      .pipe(Effect.map((rows) => rows.map((row) => roleToRecord(decodeRole(row))))),
    projects: db
      .unsafe<SqlProjectRow>(`SELECT * FROM bank_projects WHERE organization_id = ?`, [
        organizationId,
      ])
      .pipe(Effect.map((rows) => rows.map((row) => projectToRecord(decodeProject(row))))),
    facts: db
      .unsafe<SqlFactRow>(`SELECT * FROM bank_facts WHERE organization_id = ?`, [organizationId])
      .pipe(Effect.map((rows) => rows.map((row) => factToRecord(decodeFact(row))))),
    technologies: TechnologyRepo.readTechnologies(db, organizationId).pipe(
      Effect.map((rows) => rows.map(TechnologyRepo.technologyToRecord)),
    ),
    education: CredentialRepo.readEducation(db, organizationId).pipe(
      Effect.map((rows) => rows.map(CredentialRepo.educationToRecord)),
    ),
    certifications: CredentialRepo.readCertifications(db, organizationId).pipe(
      Effect.map((rows) => rows.map(CredentialRepo.certificationToRecord)),
    ),
  });
}
