import * as Applications from '@repo/jobs/contract/applications';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Sources from '@repo/jobs/contract/sources';
import * as Contacts from '@repo/jobs/repo/contacts';
import { ftsTokens } from '@repo/jobs/repo/fts';
import * as JobsModule from '@repo/jobs/repo/jobs';
import type * as Query from '@repo/jobs/types/studio-query';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

type Scope = { readonly sql: string; readonly params: ReadonlyArray<string | number> };

export const jobJoin = `FROM jobs_jobs j
  LEFT JOIN jobs_fits f ON f.organization_id = j.organization_id AND f.id = j.id`;
const alertLength = 'coalesce(json_array_length(j.prompt_alerts), 0)';
export const stopLength = 'coalesce(json_array_length(f.stops), 0)';
const jobColumns = `j.id, j.company, j.company_id, j.title, j.place, j.url, j.source, j.stage,
  j.listed, j.read_state, j.read_problem, j.pay, j.workplace, j.department, j.found_at, j.updated_at,
  j.posted_at, j.closes_at, j.applied_at, j.applied_via, j.follow_up_at,
  ${alertLength} AS alert_count, f.state AS fit_state, f.score, f.grade, f.recommendation, f.depth, ${stopLength} AS stop_count, f.rated_at,
  (SELECT count(*) FROM jobs_contacts c WHERE c.organization_id = j.organization_id AND c.job_id = j.id) AS contact_count`;

export type FitColumns = {
  readonly fit_state: string | null;
  readonly score: number | null;
  readonly grade: string | null;
  readonly recommendation: string | null;
  readonly depth: string | null;
  readonly stop_count: number | null;
  readonly rated_at: number | null;
};

type SummaryRow = FitColumns & {
  readonly id: string;
  readonly company: string;
  readonly company_id: string;
  readonly title: string;
  readonly place: string;
  readonly url: string;
  readonly source: string;
  readonly stage: string;
  readonly listed: number;
  readonly read_state: string;
  readonly read_problem: string;
  readonly pay: string;
  readonly workplace: string;
  readonly department: string;
  readonly found_at: number;
  readonly updated_at: number;
  readonly posted_at: number | null;
  readonly closes_at: number | null;
  readonly applied_at: number | null;
  readonly applied_via: string;
  readonly follow_up_at: number | null;
  readonly alert_count: number;
  readonly contact_count: number;
  readonly sort_key: number | string;
  readonly notes: string;
};

function iso(time: number | null) {
  return SyncDb.fromNullableMs(time)?.toISOString() ?? '';
}

function stageOf(stage: string): Applications.Stage {
  return Applications.stages.find((item) => item === stage) ?? 'Found';
}

export function fitOf(row: FitColumns): Query.JobSummary['fit'] {
  if (row.fit_state === null) {
    return null;
  }
  return {
    state: Jobs.fitStates.find((state) => state === row.fit_state) ?? 'rating',
    score: row.score ?? 0,
    grade: FitChecks.fitGrades.find((grade) => grade === row.grade) ?? '',
    recommendation: Jobs.recommendations.find((item) => item === row.recommendation) ?? '',
    depth: FitChecks.fitDepths.find((depth) => depth === row.depth) ?? 'deep',
    stopCount: row.stop_count ?? 0,
    ratedAt: iso(row.rated_at),
  };
}

export function summaryOf(row: SummaryRow): Query.JobSummary {
  return {
    id: row.id,
    company: row.company,
    companyId: row.company_id,
    title: row.title,
    place: row.place,
    url: row.url,
    source: JobsModule.recordSourceOf(row.source),
    foundBy: Sources.sourceIds.find((source) => source === row.source) ?? '',
    stage: stageOf(row.stage),
    listed: SyncDb.fromIntBool(row.listed),
    readState:
      row.read_state === 'reading' || row.read_state === 'failed' ? row.read_state : 'done',
    readProblem: Jobs.readProblems.find((problem) => problem === row.read_problem) ?? '',
    pay: row.pay,
    workplace: Applications.workplaces.find((item) => item === row.workplace) ?? '',
    department: row.department,
    foundAt: iso(row.found_at),
    updatedAt: iso(row.updated_at),
    postedAt: iso(row.posted_at),
    closesAt: iso(row.closes_at),
    appliedAt: iso(row.applied_at),
    appliedVia: Applications.howApplied.find((item) => item === row.applied_via) ?? '',
    followUpAt: iso(row.follow_up_at),
    promptAlertCount: row.alert_count,
    contactCount: row.contact_count,
    fit: fitOf(row),
  };
}

const sortKeys = {
  newest: { key: 'j.found_at', desc: true },
  oldest: { key: 'j.found_at', desc: false },
  updated: { key: 'j.updated_at', desc: true },
  score: { key: 'coalesce(f.score, -1)', desc: true },
  fit: { key: 'coalesce(f.score, -1)', desc: true },
  title: { key: 'lower(j.title)', desc: false },
  company: { key: 'lower(j.company)', desc: false },
  followUp: { key: 'coalesce(j.follow_up_at, 9007199254740991)', desc: false },
};

export function pageLimit(value: number | undefined) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(1, Math.min(100, Math.trunc(value)))
    : 25;
}

function readCursor(value: string | undefined, sort: keyof typeof sortKeys) {
  if (!value || value.length > 2000) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (!globalThis.Array.isArray(parsed)) {
      return null;
    }
    const [mode, key, id]: unknown[] = parsed;
    return mode === sort &&
      (typeof key === 'number' || typeof key === 'string') &&
      typeof id === 'string'
      ? { key, id }
      : null;
  } catch {
    return null;
  }
}

export function readPage(
  db: SyncDb.SqlDatabase,
  scope: Scope,
  query: Query.PageQuery & { readonly sort?: Query.JobsQuery['sort'] | undefined },
  includeNotes = false,
) {
  const sort = query.sort ?? 'newest';
  const { key, desc } = sortKeys[sort];
  const cursor = readCursor(query.cursor, sort);
  const limit = pageLimit(query.limit);
  const comparator = desc ? '<' : '>';
  const clauses = cursor ? `AND (${key} ${comparator} ? OR (${key} = ? AND j.id > ?))` : '';
  const cursorParams = cursor ? [cursor.key, cursor.key, cursor.id] : [];
  return db
    .unsafe<SummaryRow>(
      `SELECT ${jobColumns}, ${key} AS sort_key, ${includeNotes ? 'j.notes' : "''"} AS notes
     ${jobJoin} WHERE ${scope.sql} ${clauses}
     ORDER BY sort_key ${desc ? 'DESC' : 'ASC'}, j.id ASC LIMIT ?`,
      [...scope.params, ...cursorParams, limit + 1],
    )
    .pipe(
      Effect.map((result) => {
        const rows = result.slice(0, limit);
        const last = rows.at(-1);
        return {
          rows,
          nextCursor:
            last && result.length > limit ? JSON.stringify([sort, last.sort_key, last.id]) : null,
        };
      }),
    );
}

function readCounts(db: SyncDb.SqlDatabase, scope: Scope, joinFits = true) {
  return db.unsafe<{ stage: string; total: number; alerts: number }>(
    `SELECT j.stage, count(*) AS total, coalesce(sum(${alertLength} > 0), 0) AS alerts
     ${joinFits ? jobJoin : 'FROM jobs_jobs j'} WHERE ${scope.sql} GROUP BY j.stage`,
    scope.params,
  );
}

export function queryJobs(db: SyncDb.SqlDatabase, organizationId: string, query: Query.JobsQuery) {
  const clauses = ['j.organization_id = ?'];
  const params = [organizationId];
  const tokens = ftsTokens(query.q ?? '');
  if (tokens.length > 0) {
    clauses.push(`j.rowid IN (
      SELECT rowid FROM jobs_jobs_fts WHERE jobs_jobs_fts MATCH ? AND organization_id = ?
    )`);
    params.push(tokens.join(' AND '), organizationId);
  }
  if (query.companyId) {
    clauses.push('j.company_id = ?');
    params.push(query.companyId);
  }
  if (query.recommendation) {
    clauses.push('f.recommendation = ?');
    params.push(query.recommendation);
  }
  const countsScope = { sql: clauses.join(' AND '), params: [...params] };
  if (query.stage) {
    clauses.push('j.stage = ?');
    params.push(query.stage);
  } else if (query.excludeClosed) {
    clauses.push("j.stage != 'Closed'");
  }
  if (query.hasAlerts !== undefined) {
    clauses.push(`${alertLength} ${query.hasAlerts ? '>' : '='} 0`);
  }
  const pageScope = { sql: clauses.join(' AND '), params };
  return Effect.all({
    counts: readCounts(db, countsScope, Boolean(query.recommendation)),
    page: readPage(db, pageScope, query),
  }).pipe(
    Effect.map(({ counts, page }): Query.JobsPage => {
      const stageCounts = { Found: 0, Saved: 0, Applied: 0, Interviewing: 0, Offer: 0, Closed: 0 };
      let total = 0;
      let alertCount = 0;
      for (const row of counts) {
        const stage = stageOf(row.stage);
        stageCounts[stage] += row.total;
        const stageIncluded = query.stage
          ? query.stage === stage
          : !query.excludeClosed || stage !== 'Closed';
        if (stageIncluded) {
          const included = query.hasAlerts ? row.alerts : row.total - row.alerts;
          total += query.hasAlerts === undefined ? row.total : included;
        }
        if (stage !== 'Closed') {
          alertCount += row.alerts;
        }
      }
      return {
        jobs: page.rows.map(summaryOf),
        nextCursor: page.nextCursor,
        total,
        stageCounts,
        alertCount,
      };
    }),
  );
}

const activePredicate = "j.stage IN ('Applied', 'Interviewing', 'Offer')";
const archivedPredicate = `(j.stage = 'Closed' AND (j.applied_at IS NOT NULL OR EXISTS (
  SELECT 1 FROM json_each(j.stage_history) WHERE json_extract(value, '$.stage') IN ('Applied', 'Interviewing', 'Offer')
)))`;
const applicationScopes = {
  active: activePredicate,
  applied: "j.stage = 'Applied'",
  interviewing: "j.stage = 'Interviewing'",
  offer: "j.stage = 'Offer'",
  archived: archivedPredicate,
  all: `(${activePredicate} OR ${archivedPredicate})`,
};

export function queryApplications(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  query: Query.ApplicationsQuery,
) {
  const status = query.status ?? 'active';
  const scope = (predicate: string) => ({
    sql: `j.organization_id = ? AND ${predicate}`,
    params: [organizationId],
  });
  return Effect.gen(function* () {
    const [page, byStage] = yield* Effect.all([
      readPage(
        db,
        scope(applicationScopes[status]),
        { ...query, sort: query.sort ?? 'updated' },
        true,
      ),
      readCounts(db, scope(applicationScopes.all), false),
    ]);
    const totals = new Map(byStage.map((row) => [row.stage, row.total]));
    const applied = totals.get('Applied') ?? 0;
    const interviewing = totals.get('Interviewing') ?? 0;
    const offer = totals.get('Offer') ?? 0;
    const archived = totals.get('Closed') ?? 0;
    const active = applied + interviewing + offer;
    const counts = { active, applied, interviewing, offer, archived, all: active + archived };
    const contacts = yield* Contacts.contactsForJobs(
      db,
      organizationId,
      page.rows.map((row) => row.id),
    );
    const byJob = Map.groupBy(contacts, (contact) => contact.jobId);
    const result: Query.ApplicationsPage = {
      applications: page.rows.map((row) => ({
        ...summaryOf(row),
        notes: row.notes,
        contacts: byJob.get(row.id) ?? [],
      })),
      counts,
      total: counts[status],
      nextCursor: page.nextCursor,
    };
    return result;
  });
}
