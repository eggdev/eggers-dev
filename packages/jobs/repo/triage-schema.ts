import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const at = (name: string) => integer(name, { mode: 'timestamp_ms' });

/**
 * Server-only audit log of deep LLM rating attempts per job so repeated
 * failures or Saved upgrades on the same job count accurately toward the daily cap.
 */
export const jobsDeepAttempts = sqliteTable(
  'jobs_deep_attempts',
  {
    organizationId: text('organization_id').notNull(),
    id: text('id').notNull(),
    jobId: text('job_id').notNull(),
    requestedAt: at('requested_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.id] }),
    index('jobs_deep_attempts_recent').on(table.organizationId, table.requestedAt),
  ],
);
export type DeepAttemptRow = typeof jobsDeepAttempts.$inferSelect;
