import { boolean, index, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

/*
 * The tables of the knowledge bank. Each row belongs to one organization,
 * and the key is the organization and the ID. An empty text is ''. A month
 * is `YYYY-MM` or ''. A delete removes the row: the bank keeps no history.
 */

/** The roles. An empty `end` is a role that the owner holds now. */
export const bankRoles = pgTable(
  'bank_roles',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    employer: text('employer').notNull().default(''),
    title: text('title').notNull().default(''),
    start: text('start').notNull().default(''),
    end: text('end').notNull().default(''),
    private: boolean('is_private').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);

export type RoleRow = typeof bankRoles.$inferSelect;

/** The projects. An empty `role_id` is a project that belongs to no employer. */
export const bankProjects = pgTable(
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
    private: boolean('is_private').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.id] }),
    index('bank_projects_role').on(table.organizationId, table.roleId),
  ],
);

export type ProjectRow = typeof bankProjects.$inferSelect;

/** The facts. Each one belongs to one project. */
export const bankFacts = pgTable(
  'bank_facts',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    projectId: text('project_id').notNull(),
    text: text('text').notNull().default(''),
    private: boolean('is_private').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.id] }),
    index('bank_facts_project').on(table.organizationId, table.projectId),
  ],
);

export type FactRow = typeof bankFacts.$inferSelect;
