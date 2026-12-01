import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** A time, as milliseconds since the epoch. */
const at = (name: string) => integer(name, { mode: 'timestamp_ms' });

/** The owner records of notes. Each note belongs to one space of one organization. */
export const notes = sqliteTable('notes', {
  id: text('id').primaryKey().notNull(),
  organizationId: text('organization_id').notNull(),
  spaceId: text('space_id').notNull().default('general'),
  title: text('title').notNull(),
  createdAt: at('created_at').notNull(),
  updatedAt: at('updated_at').notNull(),
});

export type NoteRow = typeof notes.$inferSelect;

/** The note count of each space, written by the `count-notes` job. */
export const spaceNoteCounts = sqliteTable(
  'space_note_counts',
  {
    organizationId: text('organization_id').notNull(),
    spaceId: text('space_id').notNull(),
    noteCount: integer('note_count').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.spaceId] })],
);

export type SpaceNoteCountRow = typeof spaceNoteCounts.$inferSelect;
