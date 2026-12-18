import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** One link of the contact details, as the `links` column stores it. */
export type StoredLink = { readonly label: string; readonly url: string };

/**
 * The profile of each organization: one row, with the ID `profile`. An
 * empty field is ''. `links` holds the links in the order the owner keeps,
 * as JSON. `show_in_search` starts on.
 */
export const profiles = sqliteTable(
  'profiles',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    name: text('name').notNull().default(''),
    headline: text('headline').notNull().default(''),
    pitch: text('pitch').notNull().default(''),
    howIWork: text('how_i_work').notNull().default(''),
    voice: text('voice').notNull().default(''),
    email: text('email').notNull().default(''),
    phone: text('phone').notNull().default(''),
    place: text('place').notNull().default(''),
    links: text('links', { mode: 'json' }).$type<ReadonlyArray<StoredLink>>().notNull().default([]),
    searchTitle: text('search_title').notNull().default(''),
    searchDescription: text('search_description').notNull().default(''),
    previewImage: text('preview_image').notNull().default(''),
    showInSearch: integer('show_in_search', { mode: 'boolean' }).notNull().default(true),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);

export type ProfileRow = typeof profiles.$inferSelect;
