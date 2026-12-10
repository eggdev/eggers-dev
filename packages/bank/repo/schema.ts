import type { AgentStatsDocument } from '@repo/bank/contract/agent-stats';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** A time, as milliseconds since the epoch. */
const at = (name: string) => integer(name, { mode: 'timestamp_ms' });

/*
 * The tables of the knowledge bank. Each row belongs to one organization,
 * and the key is the organization and the ID. An empty text is ''. A month
 * is `YYYY-MM` or ''. A delete removes the row: the bank keeps no history.
 */

/**
 * The roles. An empty `end` is a role that the owner holds now. `website` is
 * the `https://` origin of the employer, such as `https://nba.com`, or ''.
 * `standard_title` is the industry-standard title beside the employer's own,
 * `location` is the place of the work or "Remote", and `legal_name` is the
 * employer's name for a resume, where '' means `employer`. `kind` is `job`
 * for work at an employer, or `side` for a side project of the owner's own.
 * `resume_role` is what a resume does with the role, where '' is not marked
 * (see `resumeRoles` in `contract/bank.ts`).
 */
export const bankRoles = sqliteTable(
  'bank_roles',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    kind: text('kind', { enum: ['job', 'side'] })
      .notNull()
      .default('job'),
    employer: text('employer').notNull().default(''),
    website: text('website').notNull().default(''),
    title: text('title').notNull().default(''),
    standardTitle: text('standard_title').notNull().default(''),
    location: text('location').notNull().default(''),
    legalName: text('legal_name').notNull().default(''),
    resumeRole: text('resume_role', { enum: ['', 'primary', 'concurrent', 'early', 'omit'] })
      .notNull()
      .default(''),
    start: text('start').notNull().default(''),
    end: text('end').notNull().default(''),
    private: integer('is_private', { mode: 'boolean' }).notNull().default(false),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);

export type RoleRow = typeof bankRoles.$inferSelect;

/**
 * The projects. An empty `role_id` is a project that belongs to no employer.
 * `is_active` is the switch "Actively working on". `team_size`, `partners`
 * and `reach` are the scope, each a short line or ''.
 */
export const bankProjects = sqliteTable(
  'bank_projects',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    roleId: text('role_id').notNull().default(''),
    name: text('name').notNull().default(''),
    context: text('context').notNull().default(''),
    action: text('action').notNull().default(''),
    result: text('result').notNull().default(''),
    learning: text('learning').notNull().default(''),
    teamSize: text('team_size').notNull().default(''),
    partners: text('partners').notNull().default(''),
    reach: text('reach').notNull().default(''),
    active: integer('is_active', { mode: 'boolean' }).notNull().default(false),
    private: integer('is_private', { mode: 'boolean' }).notNull().default(false),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.id] }),
    index('bank_projects_role').on(table.organizationId, table.roleId),
  ],
);

export type ProjectRow = typeof bankProjects.$inferSelect;

/**
 * The facts. Each one belongs to one project. `source` is `owner`, or
 * `agent-stats` for a fact that the agent stats keep. `tier` is the owner's
 * tier of the fact, where '' is not marked (see `factTiers` in `contract/bank.ts`).
 */
export const bankFacts = sqliteTable(
  'bank_facts',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    projectId: text('project_id').notNull(),
    text: text('text').notNull().default(''),
    source: text('source', { enum: ['owner', 'agent-stats'] })
      .notNull()
      .default('owner'),
    tier: text('tier', { enum: ['', 'impact', 'architecture', 'implementation', 'ops'] })
      .notNull()
      .default(''),
    private: integer('is_private', { mode: 'boolean' }).notNull().default(false),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.id] }),
    index('bank_facts_project').on(table.organizationId, table.projectId),
  ],
);

export type FactRow = typeof bankFacts.$inferSelect;

/**
 * The technologies of each project. The ID is `<project_id>:<key>`, so a
 * project holds each key once. `status` is `confirmed`, `suggested` or
 * `dismissed`, and a dismissed row stays, so the server never suggests that
 * key again. `source` is `owner` or `found`. `evidence` is the passage of
 * the project's text that names a found one, or ''.
 */
export const bankProjectTechnologies = sqliteTable(
  'bank_project_technologies',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    projectId: text('project_id').notNull(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    status: text('status', { enum: ['confirmed', 'suggested', 'dismissed'] }).notNull(),
    source: text('source', { enum: ['owner', 'found'] }).notNull(),
    evidence: text('evidence').notNull().default(''),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.id] }),
    index('bank_project_technologies_project').on(table.organizationId, table.projectId),
  ],
);

export type TechnologyRow = typeof bankProjectTechnologies.$inferSelect;

/** The schools. A month is `YYYY-MM` or ''. */
export const bankEducation = sqliteTable(
  'bank_education',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    school: text('school').notNull().default(''),
    degree: text('degree').notNull().default(''),
    field: text('field').notNull().default(''),
    start: text('start').notNull().default(''),
    end: text('end').notNull().default(''),
    honors: text('honors').notNull().default(''),
    private: integer('is_private', { mode: 'boolean' }).notNull().default(false),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);

export type EducationRow = typeof bankEducation.$inferSelect;

/**
 * The certifications. `year` is `YYYY` or '', `expires` is `YYYY-MM` or '',
 * and `link` is a whole `https://` link or ''.
 */
export const bankCertifications = sqliteTable(
  'bank_certifications',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    name: text('name').notNull().default(''),
    issuer: text('issuer').notNull().default(''),
    year: text('year').notNull().default(''),
    expires: text('expires').notNull().default(''),
    link: text('link').notNull().default(''),
    private: integer('is_private', { mode: 'boolean' }).notNull().default(false),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);

export type CertificationRow = typeof bankCertifications.$inferSelect;

/**
 * The suggestions of the writing coach, one for each text at a time. The ID
 * is `<part>:<record_id>`, where `part` is a CARL part of the project
 * `record_id`, or `fact` for the fact `record_id`. `project_id` is the
 * project in both cases, so a delete of the project takes its suggestions.
 * `state` is `writing`, `ready` or `failed`, and `problem` says why a failed
 * one shows nothing. `original` is the text the model read.
 */
export const bankSuggestions = sqliteTable(
  'bank_suggestions',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    projectId: text('project_id').notNull(),
    recordId: text('record_id').notNull(),
    part: text('part', {
      enum: ['context', 'action', 'result', 'learning', 'fact'],
    }).notNull(),
    state: text('state', { enum: ['writing', 'ready', 'failed'] }).notNull(),
    problem: text('problem', {
      enum: ['', 'not-connected', 'ungrounded', 'unchanged', 'unreadable'],
    })
      .notNull()
      .default(''),
    original: text('original').notNull().default(''),
    text: text('text').notNull().default(''),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.id] }),
    index('bank_suggestions_project').on(table.organizationId, table.projectId),
  ],
);

export type SuggestionRow = typeof bankSuggestions.$inferSelect;

/**
 * The agent stats of an organization: one row. `document` is the merged
 * document of the uploads, as JSON. `written` lists the keys of the facts
 * that the server keeps now, and `hidden` the keys of the facts that the
 * owner deleted, so a refresh never adds one back. `private_keys` lists the
 * keys of the facts the owner marked "Private", so a fact that goes when its
 * measure drops comes back private. `project_made` says the
 * server made the project once, so a project the owner deleted stays gone.
 */
export const bankAgentStats = sqliteTable(
  'bank_agent_stats',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    asOf: text('as_of').notNull(),
    document: text('document', { mode: 'json' }).$type<AgentStatsDocument>().notNull(),
    written: text('written', { mode: 'json' }).$type<Array<string>>().notNull(),
    hidden: text('hidden', { mode: 'json' }).$type<Array<string>>().notNull(),
    privateKeys: text('private_keys', { mode: 'json' }).$type<Array<string>>().notNull(),
    projectMade: integer('project_made', { mode: 'boolean' }).notNull().default(false),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);

export type AgentStatsRow = typeof bankAgentStats.$inferSelect;
