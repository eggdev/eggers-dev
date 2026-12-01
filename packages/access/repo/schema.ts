import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** A time, as milliseconds since the epoch. */
const at = (name: string) => integer(name, { mode: 'timestamp_ms' });

/** The owner records of spaces. Each space belongs to one organization. */
export const spaces = sqliteTable('spaces', {
  id: text('id').primaryKey().notNull(),
  organizationId: text('organization_id').notNull(),
  name: text('name').notNull(),
  createdAt: at('created_at').notNull(),
  updatedAt: at('updated_at').notNull(),
});

export type SpaceRow = typeof spaces.$inferSelect;

/** Who is in which space. The general space has no rows: every actor is in it. */
export const memberships = sqliteTable(
  'space_memberships',
  {
    organizationId: text('organization_id').notNull(),
    spaceId: text('space_id').notNull(),
    userId: text('user_id').notNull(),
    joinedAt: at('joined_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.spaceId, table.userId] })],
);

export type MembershipRow = typeof memberships.$inferSelect;
