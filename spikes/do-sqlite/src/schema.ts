import type { Change } from '@repo/sync/types/protocol';
import { sql } from 'drizzle-orm';
import { integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** One row for each organization: the next sync ID. */
export const syncCounters = sqliteTable('sync_counters', {
  organizationId: text('organization_id').primaryKey(),
  nextSyncId: integer('next_sync_id').notNull(),
});

/**
 * The append-only log, as SQLite holds it. `changes` and `groups` were
 * `jsonb` and `text[]` in Postgres. Here both are JSON in a text column, and
 * `json_each` reads the groups.
 */
export const syncEvents = sqliteTable(
  'sync_events',
  {
    organizationId: text('organization_id').notNull(),
    syncId: integer('sync_id').notNull(),
    transactionId: text('transaction_id'),
    changes: text('changes', { mode: 'json' }).$type<ReadonlyArray<Change>>().notNull(),
    groups: text('groups', { mode: 'json' })
      .$type<ReadonlyArray<string>>()
      .notNull()
      .default(sql`'[]'`),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.syncId] }),
    uniqueIndex('sync_events_transaction').on(table.organizationId, table.transactionId),
  ],
);

/** The public chats of each day, for the daily cap. */
export const chatDays = sqliteTable('chat_days', {
  day: text('day').primaryKey(),
  chats: integer('chats').notNull(),
});
