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
 */
export const bankRoles = sqliteTable(
  'bank_roles',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    employer: text('employer').notNull().default(''),
    website: text('website').notNull().default(''),
    title: text('title').notNull().default(''),
    start: text('start').notNull().default(''),
    end: text('end').notNull().default(''),
    private: integer('is_private', { mode: 'boolean' }).notNull().default(false),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);

export type RoleRow = typeof bankRoles.$inferSelect;

/** The projects. An empty `role_id` is a project that belongs to no employer. */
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

/** The facts. Each one belongs to one project. */
export const bankFacts = sqliteTable(
  'bank_facts',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    projectId: text('project_id').notNull(),
    text: text('text').notNull().default(''),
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
