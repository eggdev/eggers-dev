import type {
  InterviewPrepProblem,
  InterviewPrepQuestion,
} from '@repo/jobs/contract/interview-prep';
import type { FitProblem } from '@repo/jobs/contract/problems';
import type { ClosestRejected } from '@repo/jobs/contract/triage-digest';
import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const at = (name: string) => integer(name, { mode: 'timestamp_ms' });

/** Grounded interview prep per job: key problems, bank-backed Q&As, and hiring manager draft. */
export const jobsInterviewPrep = sqliteTable(
  'jobs_interview_prep',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    state: text('state').$type<'writing' | 'ready' | 'failed'>().notNull(),
    problem: text('problem').$type<FitProblem>().notNull().default(''),
    roleProblems: text('role_problems', { mode: 'json' })
      .$type<ReadonlyArray<InterviewPrepProblem>>()
      .notNull()
      .default([]),
    questions: text('questions', { mode: 'json' })
      .$type<ReadonlyArray<InterviewPrepQuestion>>()
      .notNull()
      .default([]),
    hiringManagerNote: text('hiring_manager_note').notNull().default(''),
    hiringManagerFactIds: text('hiring_manager_fact_ids', { mode: 'json' })
      .$type<ReadonlyArray<string>>()
      .notNull()
      .default([]),
    bankVersion: text('bank_version').notNull().default(''),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type InterviewPrepRow = typeof jobsInterviewPrep.$inferSelect;

/** Rolling 24-hour rapid-triage counts and closest filtered postings, one row (`digest`) per org. */
export const jobsTriageDigest = sqliteTable(
  'jobs_triage_digest',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    windowHours: integer('window_hours').notNull().default(24),
    screenedCount: integer('screened_count').notNull().default(0),
    keptCount: integer('kept_count').notNull().default(0),
    rejectedCount: integer('rejected_count').notNull().default(0),
    spamCount: integer('spam_count').notNull().default(0),
    closestRejected: text('closest_rejected', { mode: 'json' })
      .$type<ReadonlyArray<ClosestRejected>>()
      .notNull()
      .default([]),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type TriageDigestRow = typeof jobsTriageDigest.$inferSelect;
