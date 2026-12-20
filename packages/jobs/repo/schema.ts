import type { Stage, Workplace } from '@repo/jobs/contract/applications';
import type { CareerPriority, CompanyStage } from '@repo/jobs/contract/career-direction';
import type {
  FitDepth,
  FitGrade,
  FitPoint,
  FitSkill,
  GapType,
  LevelVerdict,
} from '@repo/jobs/contract/fit-checks';
import type { FitStop, PayCurrency } from '@repo/jobs/contract/hard-stops';
import type { LinkedInEntry } from '@repo/jobs/contract/linkedin';
import type { FitProblem } from '@repo/jobs/contract/problems';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import type { ResumeLine, ResumeSnapshot } from '@repo/jobs/contract/resume';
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
 * The tables of jobs. Each row belongs to one organization, and the key is
 * the organization and the ID. An empty text is ''. A time that is not set
 * yet is null. A list is a JSON array in a text column. A job is never
 * public: no route reads these tables.
 */

/** A time, as milliseconds since the epoch. */
const at = (name: string) => integer(name, { mode: 'timestamp_ms' });

/** A list of words, as a JSON array that starts empty. */
const words = (name: string) =>
  text(name, { mode: 'json' }).$type<ReadonlyArray<string>>().notNull().default([]);

/** A flag, as 0 or 1. */
const flag = (name: string) => integer(name, { mode: 'boolean' });

/** The watched companies. `board_url` is the link to the board, as the studio writes it. */
export const jobsCompanies = sqliteTable(
  'jobs_companies',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    name: text('name').notNull().default(''),
    boardUrl: text('board_url').notNull(),
    lastReadAt: at('last_read_at'),
    lastPostingCount: integer('last_posting_count').notNull().default(0),
    lastKeptCount: integer('last_kept_count').notNull().default(0),
    lastProblem: text('last_problem').notNull().default(''),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type CompanyRow = typeof jobsCompanies.$inferSelect;

/**
 * The preferences: one row for each organization, with the ID `preferences`.
 * The hard stops came later, each with a default that stops nothing.
 */
export const jobsPreferences = sqliteTable(
  'jobs_preferences',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    titleWords: words('title_words'),
    excludedWords: words('excluded_words'),
    places: words('places'),
    remote: flag('remote').notNull().default(false),
    leftOut: words('left_out'),
    authorizedIn: words('authorized_in'),
    needsSponsorship: flag('needs_sponsorship').notNull().default(false),
    payFloor: integer('pay_floor').notNull().default(0),
    payCurrency: text('pay_currency').$type<PayCurrency>().notNull().default('USD'),
    workplaces: text('workplaces', { mode: 'json' })
      .$type<ReadonlyArray<Workplace>>()
      .notNull()
      .default([]),
    targetProblems: text('target_problems').notNull().default(''),
    careerDirection: text('career_direction').notNull().default(''),
    workPace: text('work_pace').notNull().default(''),
    targetStages: text('target_stages', { mode: 'json' })
      .$type<ReadonlyArray<CompanyStage>>()
      .notNull()
      .default([]),
    priorities: text('priorities', { mode: 'json' })
      .$type<ReadonlyArray<CareerPriority>>()
      .notNull()
      .default([]),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type PreferencesRow = typeof jobsPreferences.$inferSelect;

/** One stage of the history of a job: the stage the owner set, and when. */
export type StageStep = { readonly stage: Stage; readonly at: string };

/**
 * The jobs. A posting key names one posting on one board, so an organization
 * holds each posting once. A typed job has the key ''. `posted_at` is the
 * board's own time of the posting, and `closes_at` its deadline to apply,
 * each null when the board gives none. The
 * application columns came later, each with a default, so a job from before
 * them reads as not applied.
 */
export const jobsJobs = sqliteTable(
  'jobs_jobs',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    company: text('company').notNull().default(''),
    title: text('title').notNull().default(''),
    place: text('place').notNull().default(''),
    posting: text('posting').notNull().default(''),
    url: text('url').notNull().default(''),
    source: text('source').notNull(),
    postingKey: text('posting_key').notNull().default(''),
    companyId: text('company_id').notNull().default(''),
    stage: text('stage').notNull().default('Found'),
    listed: flag('listed').notNull().default(true),
    repostCount: integer('repost_count').notNull().default(0),
    readState: text('read_state').notNull().default('done'),
    readProblem: text('read_problem').notNull().default(''),
    foundAt: at('found_at').notNull(),
    updatedAt: at('updated_at').notNull(),
    postedAt: at('posted_at'),
    closesAt: at('closes_at'),
    workplace: text('workplace').notNull().default(''),
    employment: text('employment').notNull().default(''),
    department: text('department').notNull().default(''),
    pay: text('pay').notNull().default(''),
    stageHistory: text('stage_history', { mode: 'json' })
      .$type<ReadonlyArray<StageStep>>()
      .notNull()
      .default([]),
    appliedAt: at('applied_at'),
    appliedVia: text('applied_via').notNull().default(''),
    followUpAt: at('follow_up_at'),
    notes: text('notes').notNull().default(''),
    promptAlerts: text('prompt_alerts', { mode: 'json' })
      .$type<ReadonlyArray<PromptAlert>>()
      .notNull()
      .default([]),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.id] }),
    uniqueIndex('jobs_jobs_posting')
      .on(table.organizationId, table.postingKey)
      .where(sql`${table.postingKey} <> ''`),
    index('jobs_jobs_company').on(table.organizationId, table.companyId),
  ],
);
export type JobRow = typeof jobsJobs.$inferSelect;

/** The pull of job boards: one row for each organization, with the ID `pull`. */
export const jobsPulls = sqliteTable(
  'jobs_pulls',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    running: flag('running').notNull().default(false),
    startedAt: at('started_at'),
    finishedAt: at('finished_at'),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type PullRow = typeof jobsPulls.$inferSelect;

/**
 * The sources that find jobs past the watched companies: one row for each
 * organization and source, with the source's ID (`catalog`, `hn` or `x`).
 * `cursor` marks how far the source read: the key of the last catalog board
 * read today, the HN thread and the time of its last comment read, or the
 * ID of the newest X post read. `cycle_started_at` is when the catalog's
 * daily read began, and `progress` how many of its boards that read has
 * done. `day` is the UTC day of `day_reads`, the posts of X read that day,
 * which holds the X source under its daily cap.
 */
export const jobsSources = sqliteTable(
  'jobs_sources',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    enabled: flag('enabled').notNull().default(true),
    available: flag('available').notNull().default(true),
    lastReadAt: at('last_read_at'),
    problem: text('problem').notNull().default(''),
    cursor: text('cursor').notNull().default(''),
    cycleStartedAt: at('cycle_started_at'),
    progress: integer('progress').notNull().default(0),
    total: integer('total').notNull().default(0),
    day: text('day').notNull().default(''),
    dayReads: integer('day_reads').notNull().default(0),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type SourceRow = typeof jobsSources.$inferSelect;

/**
 * The postings of jobs that the owner deleted. A pull skips each one, so a
 * deleted job never comes back. It is server data: no record syncs it.
 */
export const jobsDismissed = sqliteTable(
  'jobs_dismissed',
  {
    organizationId: text('organization_id').notNull(),
    postingKey: text('posting_key').notNull(),
    dismissedAt: at('dismissed_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.postingKey] })],
);

/** One strength of a fit rating: its sentence and the IDs of the bank facts behind it. */
export type FitStrength = { readonly text: string; readonly factIds: ReadonlyArray<string> };

/**
 * One technology of a posting, matched with the owner's confirmed ones.
 * `count` is the number of projects of the bank that use it, and 0 when the
 * bank has none: the technology is missing. `projectIds` holds the latest of
 * those projects, the latest first.
 */
export type FitTechnology = {
  readonly key: string;
  readonly name: string;
  readonly count: number;
  readonly projectIds: ReadonlyArray<string>;
};

/**
 * The fit ratings, one for each rated job, with the ID of the job. Only the
 * server writes a row. `rated_at` is null before the first rating ends.
 * `technologies` is the match of the posting's technologies, as the last
 * rating made it. The checks of `contract/fit-checks.ts` came later, each
 * with a default that reads as none. `qualifications` holds every point of
 * the posting, the duties too with the kind `duty`, so the duties needed no
 * new column; `repo/fits.ts` splits them into their own field of the record.
 */
export const jobsFits = sqliteTable(
  'jobs_fits',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    state: text('state').notNull().default('rating'),
    problem: text('problem').notNull().default(''),
    score: integer('score').notNull().default(0),
    recommendation: text('recommendation').notNull().default(''),
    summary: text('summary').notNull().default(''),
    strengths: text('strengths', { mode: 'json' })
      .$type<ReadonlyArray<FitStrength>>()
      .notNull()
      .default([]),
    gaps: words('gaps'),
    technologies: text('technologies', { mode: 'json' })
      .$type<ReadonlyArray<FitTechnology>>()
      .notNull()
      .default([]),
    stops: text('stops', { mode: 'json' }).$type<ReadonlyArray<FitStop>>().notNull().default([]),
    grade: text('grade').$type<FitGrade | ''>().notNull().default(''),
    qualifications: text('qualifications', { mode: 'json' })
      .$type<ReadonlyArray<FitPoint>>()
      .notNull()
      .default([]),
    skills: text('skills', { mode: 'json' }).$type<ReadonlyArray<FitSkill>>().notNull().default([]),
    level: text('level').$type<LevelVerdict | ''>().notNull().default(''),
    gapTypes: text('gap_types', { mode: 'json' })
      .$type<ReadonlyArray<GapType>>()
      .notNull()
      .default([]),
    roleProblem: text('role_problem').notNull().default(''),
    hiringContext: text('hiring_context').notNull().default(''),
    depth: text('depth').$type<FitDepth>().notNull().default('deep'),
    confidence: integer('confidence').notNull().default(0),
    bankVersion: text('bank_version').notNull().default(''),
    requestedAt: at('requested_at').notNull(),
    deepRequestedAt: at('deep_requested_at'),
    ratedAt: at('rated_at'),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type FitRow = typeof jobsFits.$inferSelect;

/** Whether the model is connected: one row for each organization, with the ID `fit`. */
export const jobsFitStatus = sqliteTable(
  'jobs_fit_status',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    connected: flag('connected').notNull().default(false),
    checkedAt: at('checked_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type FitStatusRow = typeof jobsFitStatus.$inferSelect;

export const jobsResumes = sqliteTable(
  'jobs_resumes',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    state: text('state').$type<'writing' | 'ready' | 'failed'>().notNull(),
    problem: text('problem').$type<FitProblem>().notNull().default(''),
    lines: text('lines', { mode: 'json' }).$type<ReadonlyArray<ResumeLine>>().notNull().default([]),
    bankVersion: text('bank_version').notNull().default(''),
    snapshots: text('snapshots', { mode: 'json' })
      .$type<ReadonlyArray<ResumeSnapshot>>()
      .notNull()
      .default([]),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type ResumeRow = typeof jobsResumes.$inferSelect;

export const jobsLinkedIn = sqliteTable(
  'jobs_linkedin',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    state: text('state').$type<'writing' | 'ready' | 'failed'>().notNull(),
    problem: text('problem').$type<FitProblem>().notNull().default(''),
    headline: text('headline').notNull().default(''),
    about: text('about').notNull().default(''),
    entries: text('entries', { mode: 'json' })
      .$type<ReadonlyArray<LinkedInEntry>>()
      .notNull()
      .default([]),
    bankVersion: text('bank_version').notNull().default(''),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type LinkedInRow = typeof jobsLinkedIn.$inferSelect;

/**
 * The contacts of the jobs: the people at a company about one job. Deleting
 * the job deletes them. `last_contacted_at` is null before the first contact.
 */
export const jobsContacts = sqliteTable(
  'jobs_contacts',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    jobId: text('job_id').notNull(),
    name: text('name').notNull().default(''),
    kind: text('kind').notNull().default('other'),
    email: text('email').notNull().default(''),
    profileUrl: text('profile_url').notNull().default(''),
    notes: text('notes').notNull().default(''),
    lastContactedAt: at('last_contacted_at'),
    createdAt: at('created_at').notNull(),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.id] }),
    index('jobs_contacts_job').on(table.organizationId, table.jobId),
  ],
);
export type ContactRow = typeof jobsContacts.$inferSelect;

/**
 * Hiring velocity and role-count summary per ATS board, updated when the server
 * reads a board on demand, during hourly watch pulls, or in daily catalog sweeps.
 */
export const jobsBoardSummaries = sqliteTable(
  'jobs_board_summaries',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    boardUrl: text('board_url').notNull(),
    totalOpenings: integer('total_openings').notNull().default(0),
    sweOpenings: integer('swe_openings').notNull().default(0),
    newestPostedAt: at('newest_posted_at'),
    newestSweAt: at('newest_swe_at'),
    workplaces: text('workplaces', { mode: 'json' })
      .$type<ReadonlyArray<Workplace>>()
      .notNull()
      .default([]),
    paySummary: text('pay_summary').notNull().default(''),
    checkedAt: at('checked_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type BoardSummaryRow = typeof jobsBoardSummaries.$inferSelect;
