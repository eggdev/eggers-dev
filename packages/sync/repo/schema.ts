import type { Change } from '@repo/sync/types/protocol';
import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/*
 * The tables of the sync engine, in the SQLite of the Durable Object. A list
 * of groups is a JSON array in a text column, read with `json_each`. A time
 * is milliseconds since the epoch in an integer column.
 */

/** One row for each organization: the next sync ID. */
export const syncCounters = sqliteTable('sync_counters', {
  organizationId: text('organization_id').primaryKey().notNull(),
  nextSyncId: integer('next_sync_id').notNull(),
});

/**
 * The append-only log. Each event has a sync ID that only increases in its
 * organization, and the sync groups of all its changes, as a JSON array.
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
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.syncId] }),
    uniqueIndex('sync_events_transaction').on(table.organizationId, table.transactionId),
  ],
);

/**
 * The proof that a transaction applied, for each event that the trim
 * deleted: its organization, its ID, the sync ID of its event and the time of
 * that event. The trim moves the row here in the transaction that deletes
 * the event, so a transaction that a client sends again applies once.
 */
export const syncTransactions = sqliteTable(
  'sync_transactions',
  {
    organizationId: text('organization_id').notNull(),
    transactionId: text('transaction_id').notNull(),
    syncId: integer('sync_id').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.transactionId] })],
);

/**
 * The last state of each record that the log holds: its groups, the sync ID
 * of its last change, its last data, and whether that change deleted it. A
 * commit updates the row in the transaction of its event, so the next change
 * of the record knows the groups that it leaves. A group load reads the
 * records of a group from here.
 */
export const syncRecords = sqliteTable(
  'sync_records',
  {
    organizationId: text('organization_id').notNull(),
    model: text('model').notNull(),
    recordId: text('record_id').notNull(),
    groups: text('groups', { mode: 'json' }).$type<ReadonlyArray<string>>().notNull(),
    syncId: integer('sync_id').notNull(),
    data: text('data', { mode: 'json' }).$type<Readonly<Record<string, unknown>> | null>(),
    deleted: integer('deleted', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.model, table.recordId] })],
);

/**
 * The outbox: each job that a server change, a route or a schedule asks for.
 * A server change writes its jobs in its own transaction, so a rollback drops
 * them. The job runner claims due jobs after the commit. The ID makes a job
 * run once, so a repeated request does nothing new.
 */
export const outboxJobs = sqliteTable(
  'sync_jobs',
  {
    id: text('id').primaryKey().notNull(),
    organizationId: text('organization_id'),
    name: text('name').notNull(),
    payload: text('payload', { mode: 'json' }).$type<unknown>().notNull(),
    status: text('status').$type<'pending' | 'running' | 'done' | 'failed'>().notNull(),
    attempts: integer('attempts').notNull().default(0),
    runAt: integer('run_at', { mode: 'timestamp_ms' }).notNull(),
    lockedUntil: integer('locked_until', { mode: 'timestamp_ms' }),
    lastError: text('last_error'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
  },
  (table) => [index('sync_jobs_due').on(table.status, table.runAt)],
);

export type JobRow = typeof outboxJobs.$inferSelect;
