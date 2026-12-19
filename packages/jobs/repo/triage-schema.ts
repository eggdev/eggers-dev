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

/**
 * Rapid-triage cache keyed by posting and profile version so unchanged
 * off-target postings rejected during automated scraping are skipped on repeat pulls
 * while surfacing recent near-miss summaries in `TriageDigest`.
 */
export const jobsScreened = sqliteTable(
  'jobs_screened',
  {
    organizationId: text('organization_id').notNull(),
    postingKey: text('posting_key').notNull(),
    contentHash: text('content_hash').notNull(),
    profileVersion: text('profile_version').notNull(),
    decision: text('decision').$type<'reject' | 'keep'>().notNull(),
    score: integer('score').notNull().default(0),
    confidence: integer('confidence').notNull().default(0),
    company: text('company').notNull().default(''),
    title: text('title').notNull().default(''),
    url: text('url').notNull().default(''),
    screenedAt: at('screened_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.postingKey] })],
);
export type ScreenedRow = typeof jobsScreened.$inferSelect;
