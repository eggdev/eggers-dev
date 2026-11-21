import { boolean, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

/** One link of the contact details, as the `links` column stores it. */
export type StoredLink = { readonly label: string; readonly url: string };

/**
 * The profile of each organization: one row, with the ID `profile`. An
 * empty field is ''. `links` holds the links in the order the owner keeps.
 * `show_in_search` starts on, also for a row from before the column.
 */
export const profiles = pgTable(
  'profiles',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    name: text('name').notNull().default(''),
    headline: text('headline').notNull().default(''),
    pitch: text('pitch').notNull().default(''),
    voice: text('voice').notNull().default(''),
    email: text('email').notNull().default(''),
    phone: text('phone').notNull().default(''),
    place: text('place').notNull().default(''),
    links: jsonb('links').$type<ReadonlyArray<StoredLink>>().notNull().default([]),
    searchTitle: text('search_title').notNull().default(''),
    searchDescription: text('search_description').notNull().default(''),
    previewImage: text('preview_image').notNull().default(''),
    showInSearch: boolean('show_in_search').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);

export type ProfileRow = typeof profiles.$inferSelect;
