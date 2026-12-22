import * as Applications from '@repo/jobs/contract/applications';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import type { Pull } from '@repo/jobs/contract/board-openings';
import * as CareerDirection from '@repo/jobs/contract/career-direction';
import * as HardStops from '@repo/jobs/contract/hard-stops';
import * as Jobs from '@repo/jobs/contract/jobs';
import type { Job, Preferences, WatchedCompany } from '@repo/jobs/contract/jobs';
import * as PreferencesModule from '@repo/jobs/contract/preferences';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import * as Sources from '@repo/jobs/contract/sources';
import * as Rows from '@repo/jobs/repo/rows-jobs';
import type { CompanyRow, JobRow, PreferencesRow, PullRow } from '@repo/jobs/repo/rows-jobs';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

/*
 * The rows of jobs, and the records and changes that leave the server. The
 * table shapes stay inside this package.
 */

/** A stored text as one of the values of its field, or the first value when it is none of them. */
function oneOf<const Values extends readonly [string, ...string[]]>(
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
    lastProblem: oneOf(Jobs.readProblems, row.lastProblem),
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
    payCurrency: oneOf(HardStops.payCurrencies, row.payCurrency),
    workplaces: row.workplaces.filter((value) => Applications.workplaces.includes(value)),
    targetProblems: row.targetProblems,
    careerDirection: row.careerDirection,
    workPace: row.workPace,
    targetStages: CareerDirection.cleanStages(row.targetStages),
    priorities: CareerDirection.cleanPriorities(row.priorities),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const preferencesToRow = (record: Preferences, organizationId: string): PreferencesRow => ({
  id: record.id,
  organizationId,
  ...PreferencesModule.preferenceListsOf(record),
  updatedAt: new Date(record.updatedAt),
});

/** The source of a job's record: a catalog job reads as pulled, one of Hacker News or X as linked. */
export function recordSourceOf(source: string): Job['source'] {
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
    foundBy: oneOf(['', ...Sources.sourceIds] as const, row.source),
    postingKey: row.postingKey,
    companyId: row.companyId,
    stage: oneOf(Applications.stages, row.stage),
    listed: row.listed,
    repostCount: row.repostCount,
    readState: oneOf(['done', 'reading', 'failed'] as const, row.readState),
    readProblem: oneOf(Jobs.readProblems, row.readProblem),
    foundAt: row.foundAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    postedAt: iso(row.postedAt),
    closesAt: iso(row.closesAt),
    workplace: oneOf(['', ...Applications.workplaces] as const, row.workplace),
    employment: row.employment,
    department: row.department,
    pay: row.pay,
    history: row.stageHistory.map((step) => ({
      stage: oneOf(Applications.stages, step.stage),
      at: step.at,
    })),
    appliedAt: iso(row.appliedAt),
    appliedVia: oneOf(['', ...Applications.howApplied] as const, row.appliedVia),
    followUpAt: iso(row.followUpAt),
    notes: row.notes,
    promptAlerts: row.promptAlerts.map((alert) =>
      PromptRules.clampPromptAlert({
        ...alert,
        kind: oneOf(PromptRules.promptAlertKinds, alert.kind),
      }),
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
      PromptRules.clampPromptAlert({
        ...alert,
        kind: oneOf(PromptRules.promptAlertKinds, alert.kind),
      }),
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
  Change.upsertChange(Jobs.watchedCompanyRecord, companyToRecord(row), {
    organizationId: row.organizationId,
  });
export const companyRemoval = (row: CompanyRow) =>
  Change.deleteChange(Jobs.watchedCompanyRecord, companyToRecord(row), {
    organizationId: row.organizationId,
  });
export const preferencesChange = (row: PreferencesRow) =>
  Change.upsertChange(Jobs.preferencesRecord, preferencesToRecord(row), {
    organizationId: row.organizationId,
  });
export const jobChange = (row: JobRow) =>
  Change.upsertChange(Jobs.jobRecord, jobToRecord(row), { organizationId: row.organizationId });
export const jobRemoval = (row: JobRow) =>
  Change.deleteChange(Jobs.jobRecord, jobToRecord(row), { organizationId: row.organizationId });
export const pullChange = (row: PullRow) =>
  Change.upsertChange(BoardOpenings.pullRecord, pullToRecord(row), {
    organizationId: row.organizationId,
  });

const first = <A>(rows: ReadonlyArray<A>) => rows[0];

export function findCompany(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return Sql.rows(
    db,
    Rows.decodeCompanyRow,
    `SELECT * FROM jobs_companies WHERE organization_id = ? AND id = ?`,
    [organizationId, id],
  ).pipe(Effect.map(first));
}

/** The watched companies of an organization, in the order the owner added them. */
export function companiesOf(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeCompanyRow,
    'SELECT * FROM jobs_companies WHERE organization_id = ? ORDER BY created_at, id',
    [organizationId],
  );
}

/** Each organization that watches at least one company. The hourly pull reads these. */
export function watchingOrganizations(db: SyncDb.SqlDatabase) {
  return db
    .unsafe<{ organizationId: string }>(
      'SELECT DISTINCT organization_id AS organizationId FROM jobs_companies',
    )
    .pipe(Effect.map((rows) => rows.map((row) => row.organizationId)));
}

/** Writes a whole watched company: it inserts the row, or replaces each field. */
export function saveCompany(db: SyncDb.SqlDatabase, row: CompanyRow) {
  return Sql.upsert(db, 'jobs_companies', Rows.decodeCompanyRow, Rows.encodeCompanyRow(row), [
    'created_at',
  ]).pipe(Effect.flatMap(storedRow('jobs_companies')));
}

/** Deletes one watched company, and returns the row it deleted, if there was one. */
export function deleteCompanyRow(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return Sql.rows(
    db,
    Rows.decodeCompanyRow,
    `DELETE FROM jobs_companies WHERE organization_id = ? AND id = ? RETURNING *`,
    [organizationId, id],
  );
}

export function findPreferences(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodePreferencesRow,
    `SELECT * FROM jobs_preferences WHERE organization_id = ? AND id = ?`,
    [organizationId, Jobs.preferencesId],
  ).pipe(Effect.map(first));
}

/** Writes the preferences: it inserts the row, or replaces each field. */
export function savePreferences(db: SyncDb.SqlDatabase, row: PreferencesRow) {
  return Sql.upsert(
    db,
    'jobs_preferences',
    Rows.decodePreferencesRow,
    Rows.encodePreferencesRow(row),
  ).pipe(Effect.flatMap(storedRow('jobs_preferences')));
}

export function findJob(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return Sql.rows(
    db,
    Rows.decodeJobRow,
    `SELECT * FROM jobs_jobs WHERE organization_id = ? AND id = ?`,
    [organizationId, id],
  ).pipe(Effect.map(first));
}

/** The job of one posting, if the organization holds it. */
export function findJobByPosting(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  postingKey: string,
) {
  return Sql.rows(
    db,
    Rows.decodeJobRow,
    `SELECT * FROM jobs_jobs WHERE organization_id = ? AND posting_key = ?`,
    [organizationId, postingKey],
  ).pipe(Effect.map(first));
}

/** The jobs that the pull of one watched company gave. */
export function jobsOfCompany(db: SyncDb.SqlDatabase, organizationId: string, companyId: string) {
  return Sql.rows(
    db,
    Rows.decodeJobRow,
    `SELECT * FROM jobs_jobs WHERE organization_id = ? AND company_id = ? AND posting_key <> ''`,
    [organizationId, companyId],
  );
}

/** The jobs of these postings, by posting key. */
export function jobsByPosting(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  postingKeys: ReadonlyArray<string>,
) {
  return Sql.rows(
    db,
    Rows.decodeJobRow,
    `SELECT * FROM jobs_jobs
     WHERE organization_id = ? AND posting_key IN (SELECT value FROM json_each(?))`,
    [organizationId, SyncDb.jsonListParam(postingKeys)],
  );
}

/** Writes a whole job: it inserts the row, or replaces each field. */
export function saveJob(db: SyncDb.SqlDatabase, row: JobRow) {
  return Sql.upsert(db, 'jobs_jobs', Rows.decodeJobRow, Rows.encodeJobRow(row), ['found_at']).pipe(
    Effect.flatMap(storedRow('jobs_jobs')),
  );
}

/** Deletes one job, and returns the row it deleted, if there was one. */
export const deleteJobRow = (db: SyncDb.SqlDatabase, organizationId: string, id: string) =>
  Sql.rows(
    db,
    Rows.decodeJobRow,
    `DELETE FROM jobs_jobs WHERE organization_id = ? AND id = ? RETURNING *`,
    [organizationId, id],
  );

export const findPull = (db: SyncDb.SqlDatabase, organizationId: string) =>
  Sql.rows(
    db,
    Rows.decodePullRow,
    `SELECT * FROM jobs_pulls WHERE organization_id = ? AND id = ?`,
    [organizationId, BoardOpenings.pullId],
  ).pipe(Effect.map(first));

/** Writes the pull state: it inserts the row, or replaces each field. */
export function savePull(db: SyncDb.SqlDatabase, row: PullRow) {
  return Sql.upsert(db, 'jobs_pulls', Rows.decodePullRow, Rows.encodePullRow(row)).pipe(
    Effect.flatMap(storedRow('jobs_pulls')),
  );
}

/** Every record of jobs of an organization. A test reads it to prove what a pull wrote. */
export function readJobs(db: SyncDb.SqlDatabase, organizationId: string) {
  return Effect.all({
    companies: companiesOf(db, organizationId),
    jobs: Sql.rows(
      db,
      Rows.decodeJobRow,
      'SELECT * FROM jobs_jobs WHERE organization_id = ? ORDER BY found_at DESC, id',
      [organizationId],
    ),
    pull: findPull(db, organizationId),
  }).pipe(
    Effect.map(({ companies, jobs, pull }) => ({
      companies: companies.map(companyToRecord),
      jobs: jobs.map(jobToRecord),
      pull: pull ? pullToRecord(pull) : undefined,
    })),
  );
}
