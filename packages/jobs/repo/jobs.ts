import { howApplied, stages, workplaces } from '@repo/jobs/contract/applications';
import { pullId, pullRecord } from '@repo/jobs/contract/board-openings';
import type { Pull } from '@repo/jobs/contract/board-openings';
import { cleanPriorities, cleanStages } from '@repo/jobs/contract/career-direction';
import { payCurrencies } from '@repo/jobs/contract/hard-stops';
import {
  jobRecord,
  preferencesId,
  preferencesRecord,
  readProblems,
  watchedCompanyRecord,
} from '@repo/jobs/contract/jobs';
import type { Job, Preferences, WatchedCompany } from '@repo/jobs/contract/jobs';
import { preferenceListsOf } from '@repo/jobs/contract/preferences';
import { clampPromptAlert, promptAlertKinds } from '@repo/jobs/contract/prompt-rules';
import { sourceIds } from '@repo/jobs/contract/sources';
import { jobsCompanies, jobsJobs, jobsPreferences, jobsPulls } from '@repo/jobs/repo/schema';
import type { CompanyRow, JobRow, PreferencesRow, PullRow } from '@repo/jobs/repo/schema';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import { inJson } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName, ne, sql } from 'drizzle-orm';
import { Effect } from 'effect';

/*
 * The rows of jobs, and the records and changes that leave the server. The
 * table shapes stay inside this package.
 */

/** A stored text as one of the values of its field, or the first value when it is none of them. */
function oneOf<const Values extends ReadonlyArray<string>>(
  values: Values,
  value: string,
): Values[number] {
  return values.find((item) => item === value) ?? values[0];
}

const iso = (date: Date | null) => (date ? date.toISOString() : '');
const dateOf = (value: string) => (value === '' ? null : new Date(value));

export function companyToRecord(row: CompanyRow): WatchedCompany {
  return {
    id: row.id,
    name: row.name,
    boardUrl: row.boardUrl,
    lastReadAt: iso(row.lastReadAt),
    lastPostingCount: row.lastPostingCount,
    lastKeptCount: row.lastKeptCount,
    lastProblem: oneOf(readProblems, row.lastProblem),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function companyToRow(record: WatchedCompany, organizationId: string): CompanyRow {
  return {
    ...record,
    organizationId,
    lastReadAt: dateOf(record.lastReadAt),
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}

export function preferencesToRecord(row: PreferencesRow): Preferences {
  return {
    id: row.id,
    titleWords: row.titleWords,
    excludedWords: row.excludedWords,
    places: row.places,
    remote: row.remote,
    leftOut: row.leftOut,
    authorizedIn: row.authorizedIn,
    needsSponsorship: row.needsSponsorship,
    payFloor: row.payFloor,
    payCurrency: oneOf(payCurrencies, row.payCurrency),
    workplaces: row.workplaces.filter((value) => workplaces.includes(value)),
    targetProblems: row.targetProblems,
    careerDirection: row.careerDirection,
    workPace: row.workPace,
    targetStages: cleanStages(row.targetStages),
    priorities: cleanPriorities(row.priorities),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const preferencesToRow = (record: Preferences, organizationId: string): PreferencesRow => ({
  id: record.id,
  organizationId,
  ...preferenceListsOf(record),
  updatedAt: new Date(record.updatedAt),
});

/** The source of a job's record: a catalog job reads as pulled, one of Hacker News or X as linked. */
function recordSourceOf(source: string): Job['source'] {
  if (source === 'catalog') {
    return 'pull';
  }
  if (source === 'hn' || source === 'x') {
    return 'link';
  }
  return oneOf(['typed', 'pull', 'link'] as const, source);
}

export function jobToRecord(row: JobRow): Job {
  return {
    id: row.id,
    company: row.company,
    title: row.title,
    place: row.place,
    posting: row.posting,
    url: row.url,
    // The `source` column also holds the source past the watched companies;
    // the record keeps it in `foundBy`, and a source an installed build knows.
    source: recordSourceOf(row.source),
    foundBy: oneOf(['', ...sourceIds] as const, row.source),
    postingKey: row.postingKey,
    companyId: row.companyId,
    stage: oneOf(stages, row.stage),
    listed: row.listed,
    repostCount: row.repostCount,
    readState: oneOf(['done', 'reading', 'failed'] as const, row.readState),
    readProblem: oneOf(readProblems, row.readProblem),
    foundAt: row.foundAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    postedAt: iso(row.postedAt),
    closesAt: iso(row.closesAt),
    workplace: oneOf(['', ...workplaces] as const, row.workplace),
    employment: row.employment,
    department: row.department,
    pay: row.pay,
    history: row.stageHistory.map((step) => ({ stage: oneOf(stages, step.stage), at: step.at })),
    appliedAt: iso(row.appliedAt),
    appliedVia: oneOf(['', ...howApplied] as const, row.appliedVia),
    followUpAt: iso(row.followUpAt),
    notes: row.notes,
    promptAlerts: row.promptAlerts.map((alert) =>
      clampPromptAlert({ ...alert, kind: oneOf(promptAlertKinds, alert.kind) }),
    ),
  };
}

/** A job record as a row. A field that a client read as missing is empty. */
export function jobToRow(record: Job, organizationId: string): JobRow {
  return {
    id: record.id,
    organizationId,
    company: record.company,
    title: record.title,
    place: record.place,
    posting: record.posting,
    url: record.url,
    source: record.foundBy || record.source,
    postingKey: record.postingKey,
    companyId: record.companyId,
    stage: record.stage,
    listed: record.listed,
    repostCount: record.repostCount ?? 0,
    readState: record.readState,
    readProblem: record.readProblem,
    foundAt: new Date(record.foundAt),
    updatedAt: new Date(record.updatedAt),
    postedAt: dateOf(record.postedAt ?? ''),
    closesAt: dateOf(record.closesAt ?? ''),
    workplace: record.workplace ?? '',
    employment: record.employment ?? '',
    department: record.department ?? '',
    pay: record.pay ?? '',
    stageHistory: (record.history ?? []).map((step) => ({ stage: step.stage, at: step.at })),
    appliedAt: dateOf(record.appliedAt ?? ''),
    appliedVia: record.appliedVia ?? '',
    followUpAt: dateOf(record.followUpAt ?? ''),
    notes: record.notes ?? '',
    promptAlerts: (record.promptAlerts ?? []).map((alert) =>
      clampPromptAlert({ ...alert, kind: oneOf(promptAlertKinds, alert.kind) }),
    ),
  };
}

/** The fields of a new job that its posting or the owner has not set: no details, not applied. */
export const unappliedJob = {
  repostCount: 0,
  postedAt: null,
  closesAt: null,
  workplace: '',
  employment: '',
  department: '',
  pay: '',
  stageHistory: [],
  appliedAt: null,
  appliedVia: '',
  followUpAt: null,
  notes: '',
  promptAlerts: [],
} as const satisfies Partial<JobRow>;

function pullToRecord(row: PullRow): Pull {
  return {
    id: row.id,
    running: row.running,
    startedAt: iso(row.startedAt),
    finishedAt: iso(row.finishedAt),
  };
}

/** The change that writes a record to each client of the organization. */
export const companyChange = (row: CompanyRow) =>
  upsertChange(watchedCompanyRecord, companyToRecord(row), { organizationId: row.organizationId });
export const companyRemoval = (row: CompanyRow) =>
  deleteChange(watchedCompanyRecord, companyToRecord(row), { organizationId: row.organizationId });
export const preferencesChange = (row: PreferencesRow) =>
  upsertChange(preferencesRecord, preferencesToRecord(row), { organizationId: row.organizationId });
export const jobChange = (row: JobRow) =>
  upsertChange(jobRecord, jobToRecord(row), { organizationId: row.organizationId });
export const jobRemoval = (row: JobRow) =>
  deleteChange(jobRecord, jobToRecord(row), { organizationId: row.organizationId });
export const pullChange = (row: PullRow) =>
  upsertChange(pullRecord, pullToRecord(row), { organizationId: row.organizationId });

const first = <A>(rows: ReadonlyArray<A>) => rows[0];

export function findCompany(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(jobsCompanies)
    .where(and(eq(jobsCompanies.organizationId, organizationId), eq(jobsCompanies.id, id)))
    .pipe(Effect.map(first));
}

/** The watched companies of an organization, in the order the owner added them. */
export function companiesOf(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsCompanies)
    .where(eq(jobsCompanies.organizationId, organizationId))
    .orderBy(jobsCompanies.createdAt, jobsCompanies.id);
}

/** Each organization that watches at least one company. The hourly pull reads these. */
export function watchingOrganizations(db: DrizzleDatabase) {
  return db
    .selectDistinct({ organizationId: jobsCompanies.organizationId })
    .from(jobsCompanies)
    .pipe(Effect.map((rows) => rows.map((row) => row.organizationId)));
}

/** Writes a whole watched company: it inserts the row, or replaces each field. */
export function saveCompany(db: DrizzleDatabase, row: CompanyRow) {
  const { id: _id, organizationId: _organizationId, createdAt: _createdAt, ...fields } = row;
  return db
    .insert(jobsCompanies)
    .values(row)
    .onConflictDoUpdate({
      target: [jobsCompanies.organizationId, jobsCompanies.id],
      set: fields,
    })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsCompanies))));
}

/** Deletes one watched company, and returns the row it deleted, if there was one. */
export function deleteCompanyRow(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .delete(jobsCompanies)
    .where(and(eq(jobsCompanies.organizationId, organizationId), eq(jobsCompanies.id, id)))
    .returning();
}

export function findPreferences(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsPreferences)
    .where(
      and(
        eq(jobsPreferences.organizationId, organizationId),
        eq(jobsPreferences.id, preferencesId),
      ),
    )
    .pipe(Effect.map(first));
}

/** Writes the preferences: it inserts the row, or replaces each field. */
export function savePreferences(db: DrizzleDatabase, row: PreferencesRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsPreferences)
    .values(row)
    .onConflictDoUpdate({
      target: [jobsPreferences.organizationId, jobsPreferences.id],
      set: fields,
    })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsPreferences))));
}

export function findJob(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(jobsJobs)
    .where(and(eq(jobsJobs.organizationId, organizationId), eq(jobsJobs.id, id)))
    .pipe(Effect.map(first));
}

/** The job of one posting, if the organization holds it. */
export function findJobByPosting(db: DrizzleDatabase, organizationId: string, postingKey: string) {
  return db
    .select()
    .from(jobsJobs)
    .where(and(eq(jobsJobs.organizationId, organizationId), eq(jobsJobs.postingKey, postingKey)))
    .pipe(Effect.map(first));
}

/** The jobs that the pull of one watched company gave. */
export function jobsOfCompany(db: DrizzleDatabase, organizationId: string, companyId: string) {
  return db
    .select()
    .from(jobsJobs)
    .where(
      and(
        eq(jobsJobs.organizationId, organizationId),
        eq(jobsJobs.companyId, companyId),
        ne(jobsJobs.postingKey, ''),
      ),
    );
}

/** The jobs of these postings, by posting key. */
export function jobsByPosting(
  db: DrizzleDatabase,
  organizationId: string,
  postingKeys: ReadonlyArray<string>,
) {
  if (postingKeys.length === 0) {
    return Effect.succeed<Array<JobRow>>([]);
  }
  const where = and(
    eq(jobsJobs.organizationId, organizationId),
    inJson(jobsJobs.postingKey, postingKeys),
  );
  return db.select().from(jobsJobs).where(where);
}

/** Writes a whole job: it inserts the row, or replaces each field. */
export function saveJob(db: DrizzleDatabase, row: JobRow) {
  const { id: _id, organizationId: _organizationId, foundAt: _foundAt, ...fields } = row;
  return db
    .insert(jobsJobs)
    .values(row)
    .onConflictDoUpdate({ target: [jobsJobs.organizationId, jobsJobs.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsJobs))));
}

/** Deletes one job, and returns the row it deleted, if there was one. */
export const deleteJobRow = (db: DrizzleDatabase, organizationId: string, id: string) =>
  db
    .delete(jobsJobs)
    .where(and(eq(jobsJobs.organizationId, organizationId), eq(jobsJobs.id, id)))
    .returning();

export const findPull = (db: DrizzleDatabase, organizationId: string) =>
  db
    .select()
    .from(jobsPulls)
    .where(and(eq(jobsPulls.organizationId, organizationId), eq(jobsPulls.id, pullId)))
    .pipe(Effect.map(first));

/** Writes the pull state: it inserts the row, or replaces each field. */
export function savePull(db: DrizzleDatabase, row: PullRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsPulls)
    .values(row)
    .onConflictDoUpdate({ target: [jobsPulls.organizationId, jobsPulls.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsPulls))));
}

/** Every record of jobs of an organization. A test reads it to prove what a pull wrote. */
export function readJobs(db: DrizzleDatabase, organizationId: string) {
  return Effect.all({
    companies: companiesOf(db, organizationId),
    jobs: db
      .select()
      .from(jobsJobs)
      .where(eq(jobsJobs.organizationId, organizationId))
      .orderBy(sql`${jobsJobs.foundAt} desc`, jobsJobs.id),
    pull: findPull(db, organizationId),
  }).pipe(
    Effect.map(({ companies, jobs, pull }) => ({
      companies: companies.map(companyToRecord),
      jobs: jobs.map(jobToRecord),
      pull: pull ? pullToRecord(pull) : undefined,
    })),
  );
}
