import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import type * as Query from '@repo/jobs/types/studio-query';
import type * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

export type CompanyJobGroup = {
  readonly companyId: string;
  readonly companyName: string;
  readonly urlKey: string;
  readonly postingBoardKey: string;
  readonly bounds: {
    readonly firstFoundAt: number;
    readonly firstId: string;
    readonly lastFoundAt: number;
    readonly lastId: string;
  } | null;
  readonly jobCount: number;
  readonly fitCount: number;
  readonly bestFit:
    | (Query.JobSummary['fit'] & { readonly id: string; readonly foundAt: number })
    | null;
};

const validNameSql = (expr: string) =>
  `(length(${expr}) BETWEEN 1 AND 100 AND ${expr} GLOB '[A-Za-z0-9]*' AND ${expr} NOT GLOB '*[^A-Za-z0-9._-]*')`;

const validPostingIdSql = (expr: string) =>
  `(${expr} = '' OR (${expr} NOT IN ('.', '..') AND length(${expr}) BETWEEN 1 AND 100 AND ${expr} NOT GLOB '*[^A-Za-z0-9._-]*'))`;

function canonicalPrefixCase(prefix: string, canonicalBase: string, isGreenhouse: boolean): string {
  const rest = `substr(j.url, ${prefix.length + 1})`;
  const seg1 = `CASE WHEN instr(${rest}, '/') > 0 THEN substr(${rest}, 1, instr(${rest}, '/') - 1) ELSE ${rest} END`;
  const after1 = `CASE WHEN instr(${rest}, '/') > 0 THEN substr(${rest}, instr(${rest}, '/') + 1) ELSE '' END`;
  const seg2 = `CASE WHEN instr(${after1}, '/') > 0 THEN substr(${after1}, 1, instr(${after1}, '/') - 1) ELSE ${after1} END`;
  const after2 = `CASE WHEN instr(${after1}, '/') > 0 THEN substr(${after1}, instr(${after1}, '/') + 1) ELSE '' END`;
  const seg3 = `CASE WHEN instr(${after2}, '/') > 0 THEN substr(${after2}, 1, instr(${after2}, '/') - 1) ELSE ${after2} END`;
  const postingExpr = isGreenhouse ? `CASE WHEN ${seg2} = 'jobs' THEN ${seg3} ELSE '' END` : seg2;
  const embedGuard = isGreenhouse ? `AND ${seg1} != 'embed'` : '';
  return `WHEN substr(j.url, 1, ${prefix.length}) = '${prefix}'
    AND substr(${rest}, 1, 1) != '/'
    AND instr(${rest}, '//') = 0
    ${embedGuard}
    AND ${validNameSql(seg1)}
    AND ${validPostingIdSql(postingExpr)}
    THEN '${canonicalBase}' || ${seg1}`;
}

/**
 * Proven canonical board URL matching `Boards.boardOf` for standard lowercase
 * https board/posting URLs (preserving Lever EU), or `NULL` otherwise.
 */
const canonicalBoardUrlSql = `CASE
  WHEN j.url != trim(j.url)
    OR instr(j.url, char(0)) > 0
    OR j.url GLOB '*[^!-~]*'
    OR j.url GLOB '*[?#%]*'
    THEN NULL
  ${canonicalPrefixCase('https://boards.greenhouse.io/', 'https://job-boards.greenhouse.io/', true)}
  ${canonicalPrefixCase('https://job-boards.greenhouse.io/', 'https://job-boards.greenhouse.io/', true)}
  ${canonicalPrefixCase('https://jobs.lever.co/', 'https://jobs.lever.co/', false)}
  ${canonicalPrefixCase('https://jobs.eu.lever.co/', 'https://jobs.eu.lever.co/', false)}
  ${canonicalPrefixCase('https://jobs.ashbyhq.com/', 'https://jobs.ashbyhq.com/', false)}
  ELSE NULL
END`;

const urlFallbackExpr = (urlExpr: string) => `CASE
  WHEN instr(${urlExpr}, char(0)) > 0
    THEN ${urlExpr}
  WHEN instr(lower(${urlExpr}), '.greenhouse.io') = 0
   AND instr(lower(${urlExpr}), '.lever.co') = 0
   AND instr(lower(${urlExpr}), '.ashbyhq.com') = 0
    THEN ''
  ELSE ${urlExpr}
END`;

/**
 * Canonical board URL key matching `Boards.boardOf`: non-board URLs collapse
 * to `''`, standard lowercase https board/posting URLs collapse to their
 * canonical board URL (preserving Lever EU), and unusual syntaxes containing
 * dotted provider suffixes fall back to the verbatim URL so JS `Boards.boardOf`
 * resolves them without false merges.
 */
const urlBoardKeySql = `coalesce(
  ${canonicalBoardUrlSql},
  ${urlFallbackExpr('j.url')}
)`;

function postingPrefixCase(provider: 'greenhouse' | 'lever' | 'ashby'): string {
  const prefix = `${provider}:`;
  const rest = `substr(j.posting_key, ${prefix.length + 1})`;
  return `WHEN substr(j.posting_key, 1, ${prefix.length}) = '${prefix}' THEN
    CASE
      WHEN ${rest} = '' OR substr(${rest}, 1, 1) = ':' THEN NULL
      WHEN instr(${rest}, ':') > 0 THEN '${prefix}' || substr(${rest}, 1, instr(${rest}, ':') - 1)
      ELSE '${prefix}' || ${rest}
    END`;
}

const canonicalPostingBoardKeySql = `CASE
  WHEN instr(j.posting_key, char(0)) > 0 THEN NULL
  ${postingPrefixCase('greenhouse')}
  ${postingPrefixCase('lever')}
  ${postingPrefixCase('ashby')}
  ELSE NULL
END`;

const postingFallbackExpr = (keyExpr: string) => `CASE
  WHEN instr(${keyExpr}, char(0)) > 0
   AND (
     (substr(${keyExpr}, 1, 11) = 'greenhouse:' AND substr(${keyExpr}, 12, 1) != ':')
     OR (substr(${keyExpr}, 1, 6) = 'lever:' AND substr(${keyExpr}, 7, 1) != ':')
     OR (substr(${keyExpr}, 1, 6) = 'ashby:' AND substr(${keyExpr}, 7, 1) != ':')
   )
    THEN ${keyExpr}
  ELSE ''
END`;

/** Case-sensitive `provider:boardName` key matching `Sources.boardOfJob`. */
const postingBoardKeySql = `coalesce(
  ${canonicalPostingBoardKeySql},
  ${postingFallbackExpr('j.posting_key')}
)`;

const groupMatchSql = `EXISTS (
  SELECT 1 FROM json_each(?) AS g
  WHERE g.value ->> 0 = j.company_id
    AND g.value ->> 1 = j.company
    AND g.value ->> 2 = ${urlBoardKeySql}
    AND g.value ->> 3 = ${postingBoardKeySql}
    AND (
      CAST(g.value ->> 4 AS INTEGER) = 0
      OR (
        (j.found_at < CAST(g.value ->> 5 AS INTEGER)
          OR (j.found_at = CAST(g.value ->> 5 AS INTEGER) AND j.id >= g.value ->> 6))
        AND (j.found_at > CAST(g.value ->> 7 AS INTEGER)
          OR (j.found_at = CAST(g.value ->> 7 AS INTEGER) AND j.id <= g.value ->> 8))
      )
    )
)`;

type GroupSelector = Pick<
  CompanyJobGroup,
  'companyId' | 'companyName' | 'urlKey' | 'postingBoardKey' | 'bounds'
>;

const encodeGroups = (groups: ReadonlyArray<GroupSelector>) =>
  JSON.stringify(
    groups.map((group) => [
      group.companyId,
      group.companyName,
      group.urlKey,
      group.postingBoardKey,
      group.bounds ? 1 : 0,
      group.bounds?.firstFoundAt ?? 0,
      group.bounds?.firstId ?? '',
      group.bounds?.lastFoundAt ?? 0,
      group.bounds?.lastId ?? '',
    ]),
  );

export function companyJobsForGroups(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  groups: ReadonlyArray<GroupSelector>,
  total: number,
  query: Query.PageQuery,
): Effect.Effect<
  { readonly jobs: Query.JobSummary[]; readonly nextCursor: string | null; readonly total: number },
  unknown
> {
  if (groups.length === 0) {
    return Effect.succeed({ jobs: [], nextCursor: null, total: 0 });
  }
  return JobQuery.readPage(
    db,
    {
      sql: `j.organization_id = ? AND ${groupMatchSql}`,
      params: [organizationId, encodeGroups(groups)],
    },
    query,
  ).pipe(
    Effect.map((page) => ({
      jobs: page.rows.map(JobQuery.summaryOf),
      nextCursor: page.nextCursor,
      total,
    })),
  );
}

export function companyContactJobIds(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  groups: ReadonlyArray<GroupSelector>,
): Effect.Effect<string[], unknown> {
  if (groups.length === 0) {
    return Effect.succeed([]);
  }
  return db
    .unsafe<{ readonly id: string }>(
      `SELECT DISTINCT j.id FROM jobs_jobs j WHERE j.organization_id = ? AND ${groupMatchSql}`,
      [organizationId, encodeGroups(groups)],
    )
    .pipe(Effect.map((rows) => rows.map((row) => row.id)));
}

/**
 * Aggregates job counts, fit counts, and best rated fit in SQL per exact
 * `(company_id, company, url_key, posting_board_key, board_epoch)` ordered in
 * `Jobs.readJobs` sequence (`found_at DESC, id ASC`) so interleaved boardless
 * jobs and equal-fit ties match `Companies.studioCompanies` identically.
 */
export function companyJobAggregates(
  db: SyncDb.SqlDatabase,
  organizationId: string,
): Effect.Effect<ReadonlyArray<CompanyJobGroup>, unknown> {
  return db
    .unsafe<
      JobQuery.FitColumns & {
        readonly company_id: string;
        readonly company: string;
        readonly url_key: string;
        readonly posting_board_key: string;
        readonly is_proven_board: number;
        readonly first_found_at: number;
        readonly first_id: string;
        readonly last_found_at: number;
        readonly last_id: string;
        readonly job_count: number;
        readonly fit_count: number;
        readonly best_job_id: string | null;
        readonly best_found_at: number | null;
      }
    >(
      `WITH raw AS (
         SELECT
           j.company_id,
           j.company,
           j.url,
           j.posting_key,
           ${canonicalBoardUrlSql} AS canonical_url_key,
           ${canonicalPostingBoardKeySql} AS canonical_posting_board_key,
           j.id,
           j.found_at,
           f.state AS fit_state,
           f.score,
           f.grade,
           f.recommendation,
           f.depth,
           ${JobQuery.stopLength} AS stop_count,
           f.rated_at
         ${JobQuery.jobJoin}
         WHERE j.organization_id = ?
       ),
       base AS (
         SELECT
           company_id,
           company,
           coalesce(canonical_url_key, ${urlFallbackExpr('url')}) AS url_key,
           coalesce(canonical_posting_board_key, ${postingFallbackExpr('posting_key')}) AS posting_board_key,
           CASE
             WHEN canonical_url_key IS NOT NULL OR canonical_posting_board_key IS NOT NULL THEN 1
             ELSE 0
           END AS is_proven_board,
           id,
           found_at,
           fit_state,
           score,
           grade,
           recommendation,
           depth,
           stop_count,
           rated_at
         FROM raw
       ),
       flagged AS (
         SELECT
           *,
           CASE
             WHEN (url_key != '' OR posting_board_key != '')
              AND row_number() OVER (
                    PARTITION BY company_id, company, url_key, posting_board_key
                    ORDER BY found_at DESC, id ASC
                  ) = 1
             THEN 1
             ELSE 0
           END AS is_first_board
         FROM base
       ),
       epoched AS (
         SELECT
           *,
           CASE
             WHEN is_proven_board = 1 THEN 0
             ELSE sum(is_first_board) OVER (
               ORDER BY found_at DESC, id ASC
               ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
             )
           END AS board_epoch
         FROM flagged
       ),
       ranked AS (
         SELECT
           *,
           row_number() OVER (
             PARTITION BY company_id, company, url_key, posting_board_key, board_epoch
             ORDER BY
               CASE WHEN fit_state = 'rated' THEN 0 ELSE 1 END ASC,
               coalesce(score, -1) DESC,
               coalesce(rated_at, -1) DESC,
               found_at DESC,
               id ASC
           ) AS rn,
           row_number() OVER (
             PARTITION BY company_id, company, url_key, posting_board_key, board_epoch
             ORDER BY found_at DESC, id ASC
           ) AS seq_first,
           row_number() OVER (
             PARTITION BY company_id, company, url_key, posting_board_key, board_epoch
             ORDER BY found_at ASC, id DESC
           ) AS seq_last
         FROM epoched
       ),
       totals AS (
         SELECT
           company_id,
           company,
           url_key,
           posting_board_key,
           board_epoch,
           min(is_proven_board) AS is_proven_board,
           count(*) AS job_count,
           count(fit_state) AS fit_count
         FROM epoched
         GROUP BY company_id, company, url_key, posting_board_key, board_epoch
       )
       SELECT
         t.company_id,
         t.company,
         t.url_key,
         t.posting_board_key,
         t.is_proven_board,
         fs.found_at AS first_found_at,
         fs.id AS first_id,
         ls.found_at AS last_found_at,
         ls.id AS last_id,
         t.job_count,
         t.fit_count,
         r.id AS best_job_id,
         r.found_at AS best_found_at,
         r.fit_state,
         r.score,
         r.grade,
         r.recommendation,
         r.depth,
         r.stop_count,
         r.rated_at
       FROM totals t
       JOIN ranked fs
         ON fs.company_id = t.company_id
        AND fs.company = t.company
        AND fs.url_key = t.url_key
        AND fs.posting_board_key = t.posting_board_key
        AND fs.board_epoch = t.board_epoch
        AND fs.seq_first = 1
       JOIN ranked ls
         ON ls.company_id = t.company_id
        AND ls.company = t.company
        AND ls.url_key = t.url_key
        AND ls.posting_board_key = t.posting_board_key
        AND ls.board_epoch = t.board_epoch
        AND ls.seq_last = 1
       LEFT JOIN ranked r
         ON r.company_id = t.company_id
        AND r.company = t.company
        AND r.url_key = t.url_key
        AND r.posting_board_key = t.posting_board_key
        AND r.board_epoch = t.board_epoch
        AND r.rn = 1
       ORDER BY fs.found_at DESC, fs.id ASC`,
      [organizationId],
    )
    .pipe(
      Effect.map((rows) =>
        rows.map((row) => {
          const fit = row.fit_state === 'rated' ? JobQuery.fitOf(row) : null;
          const hasBounds = Number(row.is_proven_board) === 0;
          return {
            companyId: row.company_id,
            companyName: row.company,
            urlKey: row.url_key,
            postingBoardKey: row.posting_board_key,
            bounds: hasBounds
              ? {
                  firstFoundAt: Number(row.first_found_at),
                  firstId: row.first_id,
                  lastFoundAt: Number(row.last_found_at),
                  lastId: row.last_id,
                }
              : null,
            jobCount: Number(row.job_count),
            fitCount: Number(row.fit_count),
            bestFit:
              fit && row.best_job_id
                ? { id: row.best_job_id, foundAt: Number(row.best_found_at), ...fit }
                : null,
          };
        }),
      ),
    );
}
