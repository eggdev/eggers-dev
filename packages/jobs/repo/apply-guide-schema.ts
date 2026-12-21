import type { ApplyArtifact, ApplyChannel } from '@repo/jobs/contract/apply-guide';
import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const at = (name: string) => integer(name, { mode: 'timestamp_ms' });
const flag = (name: string) => integer(name, { mode: 'boolean' });

/**
 * Per-company application instructions extracted deterministically from a
 * company's own careers page, shared across all job listings at that company.
 */
export const jobsCompanyApplyGuides = sqliteTable(
  'jobs_company_apply_guides',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    company: text('company').notNull().default(''),
    careersUrl: text('careers_url').notNull().default(''),
    channel: text('channel').$type<ApplyChannel>().notNull().default('ats'),
    email: text('email').notNull().default(''),
    subjectHint: text('subject_hint').notNull().default(''),
    externalUrl: text('external_url').notNull().default(''),
    artifacts: text('artifacts', { mode: 'json' })
      .$type<ReadonlyArray<ApplyArtifact>>()
      .notNull()
      .default([]),
    snippet: text('snippet').notNull().default(''),
    overridesAts: flag('overrides_ats').notNull().default(false),
    lastCheckedAt: at('last_checked_at'),
    lastProblem: text('last_problem').notNull().default(''),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type CompanyApplyGuideRow = typeof jobsCompanyApplyGuides.$inferSelect;
