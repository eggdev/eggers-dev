import * as Applications from '@repo/jobs/contract/applications';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Pay from '@repo/jobs/contract/pay';
import * as Places from '@repo/jobs/contract/places';
import * as Sources from '@repo/jobs/contract/sources';
import { ftsTokens } from '@repo/jobs/repo/fts';
import * as JobsModule from '@repo/jobs/repo/jobs';
import type * as Query from '@repo/jobs/types/studio-query';
import * as SyncDb from '@repo/sync/service/database';
import { Clock, Effect } from 'effect';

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

function likeEscape(value: string) {
  return value.replaceAll(/[\\%_]/gu, (char) => `\\${char}`);
}

/** A `LIKE` pattern for a whole-word phrase, matched against a place whose punctuation was normalized to spaces. */
function paddedPattern(phrase: string): string {
  const term = likeEscape(
    phrase
      .toLowerCase()
      .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
      .replaceAll(/\s+/gu, ' '),
  );
  return `% ${term} %`;
}

/** SQL that normalizes a place to lowercase words separated by single spaces, so punctuation ("NYC, NY", "(NYC)", "Remote/NYC") is a word boundary, not part of a token. */
function normalizedPlaceSql(column: string): string {
  let expr = `lower(${column})`;
  for (const punct of [',', '.', '/', '-', '(', ')', ':', ';']) {
    expr = `replace(${expr}, '${punct}', ' ')`;
  }
  expr = `replace(replace(${expr}, '  ', ' '), '  ', ' ')`;
  return `(' ' || ${expr} || ' ')`;
}

function ftsClause() {
  return `j.rowid IN (SELECT rowid FROM jobs_jobs_fts WHERE jobs_jobs_fts MATCH ? AND organization_id = ?)`;
}

function readSalaryCursor(value: string | undefined, sort: keyof typeof sortKeys): number {
  if (!value) {
    return 0;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      globalThis.Array.isArray(parsed) &&
      parsed[0] === 'salary' &&
      parsed[1] === sort &&
      typeof parsed[2] === 'number'
    ) {
      return Math.max(0, Math.trunc(parsed[2]));
    }
  } catch {
    // Fall through to the first page.
  }
  return 0;
}

/** Every row of a scope in sort order, without a page limit: the salary filter parses pay in TypeScript, so it must see every candidate. */
function readAllRows(db: SyncDb.SqlDatabase, scope: Scope, sort: keyof typeof sortKeys) {
  const { key, desc } = sortKeys[sort];
  return db.unsafe<SummaryRow>(
    `SELECT ${jobColumns}, ${key} AS sort_key ${jobJoin} WHERE ${scope.sql} ORDER BY sort_key ${desc ? 'DESC' : 'ASC'}, j.id ASC`,
    [...scope.params],
  );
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
    // Treat a malformed pagination cursor like an absent cursor.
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

export function readCounts(db: SyncDb.SqlDatabase, scope: Scope, joinFits = true) {
  return db.unsafe<{ stage: string; total: number; alerts: number }>(
    `SELECT j.stage, count(*) AS total, coalesce(sum(${alertLength} > 0), 0) AS alerts
     ${joinFits ? jobJoin : 'FROM jobs_jobs j'} WHERE ${scope.sql} GROUP BY j.stage`,
    scope.params,
  );
}

/** Salary-bounded jobs: pay is free text, so candidates are read in full and the yearly USD top is parsed in TypeScript. */
function queryJobsBySalary(
  db: SyncDb.SqlDatabase,
  scope: Scope,
  query: Query.JobsQuery,
  payMin: number | undefined,
  payMax: number | undefined,
) {
  return Effect.gen(function* () {
    const rows = yield* readAllRows(db, scope, query.sort ?? 'newest');
    const priced = rows.filter((row) => {
      const top = Pay.yearlyUsdTopOf(row.pay);
      return (
        top !== undefined &&
        (payMin === undefined || top >= payMin) &&
        (payMax === undefined || top <= payMax)
      );
    });
    const stageCounts = { Found: 0, Saved: 0, Applied: 0, Interviewing: 0, Offer: 0, Closed: 0 };
    let alertCount = 0;
    for (const row of priced) {
      stageCounts[stageOf(row.stage)] += 1;
      if (row.stage !== 'Closed' && row.alert_count > 0) {
        alertCount += 1;
      }
    }
    const filtered = priced.filter((row) => {
      if (query.stage) {
        if (row.stage !== query.stage) {
          return false;
        }
      } else if (query.excludeClosed && row.stage === 'Closed') {
        return false;
      }
      return query.hasAlerts === undefined || row.alert_count > 0 === query.hasAlerts;
    });
    const offset = readSalaryCursor(query.cursor, query.sort ?? 'newest');
    const limit = pageLimit(query.limit);
    const pageRows = filtered.slice(offset, offset + limit);
    const last = pageRows.at(-1);
    return {
      jobs: pageRows.map(summaryOf),
      nextCursor:
        last && offset + limit < filtered.length
          ? JSON.stringify(['salary', query.sort ?? 'newest', offset + limit, last.id])
          : null,
      total: filtered.length,
      stageCounts,
      alertCount,
    } satisfies Query.JobsPage;
  });
}

/** The skill filter: posting FTS (long, word-only skills) or the rated fit's technologies/skills. */
function skillClause(
  skill: string,
  organizationId: string,
  clauses: string[],
  params: (string | number)[],
) {
  // Short or symbol-heavy skills (C++, C#, Go, R) must not become FTS
  // prefix wildcards ("c"*, "go"*, "r"*), which match nearly every job:
  // they match only the structured fit skills and technologies below.
  const useFts = skill.length >= 3 && /^[\p{L}\p{N} ]+$/u.test(skill);
  const skillTokens = useFts ? ftsTokens(skill) : [];
  const compact = skill.toLowerCase().replaceAll(/[^a-z0-9]/gu, '');
  const lower = skill.toLowerCase();
  clauses.push(
    `(${skillTokens.length > 0 ? ftsClause() : ''}${skillTokens.length > 0 ? ' OR ' : ''}EXISTS (SELECT 1 FROM json_each(coalesce(f.technologies, '[]')) WHERE lower(json_extract(value, '$.name')) = ? OR lower(json_extract(value, '$.key')) = ? OR replace(lower(json_extract(value, '$.name')), ' ', '') = ? OR lower(json_extract(value, '$.key')) = ?) OR EXISTS (SELECT 1 FROM json_each(coalesce(f.skills, '[]')) WHERE lower(json_extract(value, '$.name')) = ? OR replace(lower(json_extract(value, '$.name')), ' ', '') = ?))`,
  );
  if (skillTokens.length > 0) {
    params.push(skillTokens.join(' AND '), organizationId);
  }
  params.push(lower, lower, compact, compact, lower, compact);
}

const dayMs = 86_400_000;
const postedWindowMs: globalThis.Record<Query.PostedFilter, number> = {
  '24h': dayMs,
  '3d': 3 * dayMs,
  '7d': 7 * dayMs,
};

/** The quality filters (place, workplace, posted, role, skill, fit score) as SQL clauses. */
function qualityClauses(
  query: Query.JobsQuery,
  organizationId: string,
  clauses: string[],
  params: (string | number)[],
  postedCutoff: number | undefined,
) {
  const place = query.place?.trim();
  if (place) {
    const terms = Places.placeSearchTerms(place).filter(Boolean);
    if (terms.length > 0) {
      const exclusions = Places.placeStateExclusions(place);
      const positive = `(${terms
        .map(
          () =>
            `${normalizedPlaceSql('j.place')} LIKE ? ESCAPE '\\' OR ${normalizedPlaceSql('j.workplace')} LIKE ? ESCAPE '\\'`,
        )
        .join(' OR ')})`;
      clauses.push(
        exclusions.length > 0
          ? `${positive} AND NOT EXISTS (SELECT 1 FROM json_each(?) AS excluded WHERE ${normalizedPlaceSql('j.place')} LIKE excluded.value ESCAPE '\\')`
          : positive,
      );
      for (const term of terms) {
        const pattern = paddedPattern(term);
        params.push(pattern, pattern);
      }
      if (exclusions.length > 0) {
        params.push(SyncDb.jsonListParam(exclusions.map((exclusion) => paddedPattern(exclusion))));
      }
    }
  }
  if (query.workplace === 'remote-us') {
    // One JSON parameter of whole-word patterns, not one bind per state.
    clauses.push(
      `(j.workplace = 'Remote' OR lower(j.place) LIKE '%remote%') AND EXISTS (SELECT 1 FROM json_each(?) AS us WHERE ${normalizedPlaceSql('j.place')} LIKE us.value ESCAPE '\\')`,
    );
    params.push(
      SyncDb.jsonListParam(Places.usPlacePatterns().map((token) => paddedPattern(token))),
    );
  } else if (query.workplace) {
    clauses.push('j.workplace = ?');
    params.push(query.workplace);
  }
  if (postedCutoff !== undefined) {
    clauses.push('coalesce(j.posted_at, j.found_at) >= ?');
    params.push(postedCutoff);
  }
  const role = query.role?.trim();
  if (role) {
    clauses.push("(lower(j.title) LIKE ? ESCAPE '\\' OR lower(j.department) LIKE ? ESCAPE '\\')");
    params.push(`%${likeEscape(role.toLowerCase())}%`, `%${likeEscape(role.toLowerCase())}%`);
  }
  if (query.skill?.trim()) {
    skillClause(query.skill.trim(), organizationId, clauses, params);
  }
  if (query.scoreMin !== undefined || query.scoreMax !== undefined) {
    // Unrated rows default to score 0; only a rated fit may match a bound.
    clauses.push("f.state = 'rated' AND f.score > 0");
  }
  if (query.scoreMin !== undefined) {
    clauses.push('f.score >= ?');
    params.push(query.scoreMin);
  }
  if (query.scoreMax !== undefined) {
    clauses.push('f.score <= ?');
    params.push(query.scoreMax);
  }
}

function summarizeStageCounts(
  counts: ReadonlyArray<{
    readonly stage: string;
    readonly total: number;
    readonly alerts: number;
  }>,
  query: Query.JobsQuery,
) {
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
  return { total, stageCounts, alertCount };
}

export function queryJobs(db: SyncDb.SqlDatabase, organizationId: string, query: Query.JobsQuery) {
  return Effect.gen(function* () {
    const clauses = ['j.organization_id = ?'];
    const params: (string | number)[] = [organizationId];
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
    const postedCutoff = query.posted
      ? (yield* Clock.currentTimeMillis) - postedWindowMs[query.posted]
      : undefined;
    qualityClauses(query, organizationId, clauses, params, postedCutoff);
    const countsScope = { sql: clauses.join(' AND '), params: [...params] };
    const { payMin, payMax } = query;
    if (payMin !== undefined || payMax !== undefined) {
      // Unpriced jobs cannot match a salary bound; keep them out of the scan.
      countsScope.sql += " AND j.pay != ''";
      return yield* queryJobsBySalary(db, countsScope, query, payMin, payMax);
    }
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
    const { counts, page } = yield* Effect.all({
      counts: readCounts(
        db,
        countsScope,
        query.recommendation !== undefined ||
          query.skill !== undefined ||
          query.scoreMin !== undefined ||
          query.scoreMax !== undefined,
      ),
      page: readPage(db, pageScope, query),
    });
    const { total, stageCounts, alertCount } = summarizeStageCounts(counts, query);
    return {
      jobs: page.rows.map(summaryOf),
      nextCursor: page.nextCursor,
      total,
      stageCounts,
      alertCount,
    } satisfies Query.JobsPage;
  });
}
