import * as Applications from '@repo/jobs/contract/applications';
import type {
  BoardCompanySearchResult,
  BoardOpeningSearchResult,
  BoardSearchQuery,
  CompanyMatchSample,
  CompanyOpeningMatch,
  IndexedOpening,
  OpeningSortColumn,
} from '@repo/jobs/contract/board-search';
import * as Dedupe from '@repo/jobs/contract/dedupe';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as BoardOpeningsQuery from '@repo/jobs/repo/board-openings-query';
import * as Rows from '@repo/jobs/repo/rows-boards';
import type { BoardOpeningRow } from '@repo/jobs/repo/rows-boards';
import * as Sql from '@repo/jobs/repo/sql';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

function resolveOpeningUniqueness(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  rows: ReadonlyArray<BoardOpeningRow>,
  now: number,
) {
  return Effect.gen(function* () {
    const nameCounts = new Map<string, number>();
    const urlCounts = new Map<string, number>();
    if (rows.length === 0) {
      return { nameCounts, urlCounts };
    }
    const pageBoardIds = new Set(rows.map((row) => row.boardId));
    const pageCompanyNorms = new Set(
      rows.map((row) => Dedupe.nameKeyOf(row.companyName, 'role')).filter(Boolean),
    );
    const pageUrls = [...new Set(rows.map((row) => row.url).filter(Boolean))];
    const activeBoards = yield* db.unsafe<{ boardId: string; companyName: string }>(
      `SELECT DISTINCT board_id AS boardId, company_name AS companyName
       FROM jobs_board_openings WHERE organization_id = ? AND closes_at IS NULL
       UNION
       SELECT DISTINCT board_id AS boardId, company_name AS companyName
       FROM jobs_board_openings WHERE organization_id = ? AND closes_at > ?`,
      [organizationId, organizationId, now],
    );
    const relevantBoardIds = activeBoards
      .filter(
        (entry) =>
          pageBoardIds.has(entry.boardId) ||
          pageCompanyNorms.has(Dedupe.nameKeyOf(entry.companyName, 'role')),
      )
      .map((entry) => entry.boardId);

    const branches: string[] = [];
    const params: (string | number)[] = [];
    if (relevantBoardIds.length > 0) {
      branches.push(
        `SELECT board_id, posting_id, company_name AS companyName, title, url
         FROM jobs_board_openings WHERE ${BoardOpenings.activeOpeningCondition}
           AND board_id IN (SELECT value FROM json_each(?))`,
      );
      params.push(organizationId, now, SyncDb.jsonListParam(relevantBoardIds));
    }
    if (pageUrls.length > 0) {
      branches.push(
        `SELECT board_id, posting_id, company_name AS companyName, title, url
         FROM jobs_board_openings WHERE ${BoardOpenings.activeOpeningCondition}
           AND url IN (SELECT value FROM json_each(?))`,
      );
      params.push(organizationId, now, SyncDb.jsonListParam(pageUrls));
    }
    const candidates =
      branches.length === 0
        ? []
        : yield* db.unsafe<{
            board_id: string;
            posting_id: string;
            companyName: string;
            title: string;
            url: string;
          }>(branches.join(' UNION '), params);

    for (const item of candidates) {
      const nameKey = Dedupe.nameKeyOf(item.companyName, item.title);
      if (nameKey) {
        nameCounts.set(nameKey, (nameCounts.get(nameKey) ?? 0) + 1);
      }
      if (item.url) {
        urlCounts.set(item.url, (urlCounts.get(item.url) ?? 0) + 1);
      }
    }
    return { nameCounts, urlCounts };
  });
}

function rowToIndexedOpening(
  row: BoardOpeningRow,
  nameCounts: ReadonlyMap<string, number>,
  urlCounts: ReadonlyMap<string, number>,
): IndexedOpening {
  const nameKey = Dedupe.nameKeyOf(row.companyName, row.title);
  return {
    boardId: row.boardId,
    boardUrl: row.boardUrl,
    companyName: row.companyName,
    id: row.postingId,
    title: row.title,
    department: row.department,
    place: row.place,
    workplace: row.workplace,
    postedAt: row.postedAt ? row.postedAt.toISOString() : '',
    pay: row.pay,
    url: row.url,
    isSoftware: row.isSoftware,
    checkedAt: row.checkedAt.toISOString(),
    uniqueName: nameKey ? (nameCounts.get(nameKey) ?? 0) <= 1 : true,
    uniqueUrl: row.url ? (urlCounts.get(row.url) ?? 0) <= 1 : true,
  };
}

function selectOpeningPage(
  db: SyncDb.SqlDatabase,
  where: NonNullable<ReturnType<typeof BoardOpeningsQuery.buildOpeningWhere>>,
  sort: OpeningSortColumn,
  dir: 'asc' | 'desc',
  offset: number,
  pageSize: number,
) {
  if (sort === 'pay') {
    return BoardOpeningsQuery.selectPaySortedPage(db, where, dir, offset, pageSize);
  }
  return Sql.rows(
    db,
    Rows.decodeBoardOpeningRow,
    `SELECT * FROM jobs_board_openings WHERE ${where.sql}
     ORDER BY ${BoardOpeningsQuery.openingOrderBy(sort, dir)} LIMIT ? OFFSET ?`,
    [...where.params, pageSize, offset],
  );
}

function requestedPageOf(query: BoardSearchQuery): number {
  const rawCursor = query.cursor?.trim();
  if (rawCursor && /^\d+$/u.test(rawCursor)) {
    const parsed = Number(rawCursor);
    if (Number.isSafeInteger(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return Math.max(0, Math.trunc(query.page ?? 0));
}

/** Searches and paginates active indexed openings across all boards for `organizationId`. */
export function queryBoardOpenings(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  query: BoardSearchQuery,
  directoryBoards: ReadonlyArray<DirectoryBoard>,
  now: number,
): Effect.Effect<BoardOpeningSearchResult, unknown> {
  const pageSize = BoardOpeningsQuery.boundedPageSize(query);
  const requestedPage = requestedPageOf(query);
  const sort: OpeningSortColumn = query.sort ?? 'newest';
  const dir: 'asc' | 'desc' =
    query.dir ?? (sort === 'company' || sort === 'title' ? 'asc' : 'desc');
  const where = BoardOpeningsQuery.buildOpeningWhere(organizationId, query, directoryBoards, now);

  return Effect.gen(function* () {
    const indexTotals = yield* BoardOpenings.boardIndexCounts(db, organizationId, now);
    if (!where) {
      return {
        total: 0,
        totalBoards: 0,
        indexedBoards: indexTotals.indexedBoards,
        indexedOpenings: indexTotals.totalOpenings,
        indexedSweOpenings: indexTotals.sweOpenings,
        page: 0,
        pageSize,
        nextCursor: null,
        openings: [],
      };
    }
    const countsRows = yield* db.unsafe<{ total: number; totalBoards: number }>(
      `SELECT count(*) AS total, count(DISTINCT board_id) AS totalBoards
       FROM jobs_board_openings WHERE ${where.sql}`,
      where.params,
    );
    const total = Number(countsRows[0]?.total ?? 0);
    const totalBoards = Number(countsRows[0]?.totalBoards ?? 0);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount - 1);
    const offset = page * pageSize;
    const nextCursor = (page + 1) * pageSize < total ? String(page + 1) : null;

    const rows =
      total === 0 ? [] : yield* selectOpeningPage(db, where, sort, dir, offset, pageSize);
    const { nameCounts, urlCounts } = yield* resolveOpeningUniqueness(
      db,
      organizationId,
      rows,
      now,
    );

    return {
      total,
      totalBoards,
      indexedBoards: indexTotals.indexedBoards,
      indexedOpenings: indexTotals.totalOpenings,
      indexedSweOpenings: indexTotals.sweOpenings,
      page,
      pageSize,
      nextCursor,
      openings: rows.map((row) => rowToIndexedOpening(row, nameCounts, urlCounts)),
    };
  });
}

function matchWorkplacesOf(agg: {
  readonly hasRemote: number;
  readonly hasHybrid: number;
  readonly hasOnsite: number;
}) {
  return Applications.workplaces.filter((place) => {
    if (place === 'Remote') {
      return Number(agg.hasRemote) > 0;
    }
    if (place === 'Hybrid') {
      return Number(agg.hasHybrid) > 0;
    }
    return Number(agg.hasOnsite) > 0;
  });
}

/** Returns per-company matching counts, exact conjunction facets, and top 3 sample openings. */
export function queryBoardCompanyMatches(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  query: BoardSearchQuery,
  directoryBoards: ReadonlyArray<DirectoryBoard>,
  now: number,
): Effect.Effect<BoardCompanySearchResult, unknown> {
  const where = BoardOpeningsQuery.buildOpeningWhere(organizationId, query, directoryBoards, now);

  return Effect.gen(function* () {
    const [indexTotals, summaryRows] = yield* Effect.all([
      BoardOpenings.boardIndexCounts(db, organizationId, now),
      db.unsafe<{ id: string; totalOpenings: number; hasOpenings: number }>(
        `SELECT s.id, s.total_openings AS totalOpenings,
           EXISTS (SELECT 1 FROM jobs_board_openings o WHERE o.organization_id = s.organization_id AND o.board_id = s.id) AS hasOpenings
         FROM jobs_board_summaries s WHERE s.organization_id = ?`,
        [organizationId],
      ),
    ]);

    // Pre-migration summaries with totalOpenings > 0 lack `jobs_board_openings` rows; keep them out until re-indexed.
    const indexedBoardIds = summaryRows
      .filter((row) => row.totalOpenings === 0 || Number(row.hasOpenings) > 0)
      .map((row) => row.id);

    if (!where) {
      return {
        indexedBoards: indexTotals.indexedBoards,
        indexedOpenings: indexTotals.totalOpenings,
        indexedSweOpenings: indexTotals.sweOpenings,
        totalMatchingOpenings: 0,
        indexedBoardIds,
        matches: [],
      };
    }

    const aggregates = yield* db.unsafe<{
      boardId: string;
      boardUrl: string;
      matchingCount: number;
      matchingSweCount: number;
      newestMatchAt: number | null;
      hasRemote: number;
      hasHybrid: number;
      hasOnsite: number;
      swePay: string | null;
      anyPay: string | null;
    }>(
      `SELECT board_id AS boardId, max(board_url) AS boardUrl, count(*) AS matchingCount,
         coalesce(sum(is_software), 0) AS matchingSweCount,
         max(CASE WHEN posted_at <= ? THEN posted_at END) AS newestMatchAt,
         max(workplace = 'Remote') AS hasRemote, max(workplace = 'Hybrid') AS hasHybrid,
         max(workplace = 'On-site') AS hasOnsite,
         max(CASE WHEN is_software = 1 AND trim(pay) <> '' THEN pay END) AS swePay,
         max(CASE WHEN trim(pay) <> '' THEN pay END) AS anyPay
       FROM jobs_board_openings WHERE ${where.sql} GROUP BY board_id`,
      [now, ...where.params],
    );

    const sampleRows =
      aggregates.length === 0
        ? []
        : yield* db.unsafe<{
            boardId: string;
            postingId: string;
            title: string;
            place: string;
            workplace: string;
            postedAt: number | null;
            pay: string;
            url: string;
            isSoftware: number;
          }>(
            `SELECT * FROM (
         SELECT board_id AS boardId, posting_id AS postingId, title, place, workplace, posted_at AS postedAt,
           pay, url, is_software AS isSoftware,
           row_number() OVER (PARTITION BY board_id ORDER BY posted_at IS NULL, posted_at DESC,
             is_software DESC, lower(title), posting_id) AS rank
         FROM jobs_board_openings WHERE ${where.sql}
       ) WHERE rank <= 3 ORDER BY boardId, rank`,
            where.params,
          );

    const samplesByBoard = new Map<string, CompanyMatchSample[]>();
    for (const row of sampleRows) {
      const list = samplesByBoard.get(row.boardId) ?? [];
      list.push({
        id: row.postingId,
        title: row.title,
        place: row.place,
        workplace: row.workplace,
        postedAt: BoardOpeningsQuery.isoOf(row.postedAt),
        pay: row.pay,
        url: row.url,
        isSoftware: Boolean(row.isSoftware),
      });
      samplesByBoard.set(row.boardId, list);
    }

    let totalMatchingOpenings = 0;
    const matches: CompanyOpeningMatch[] = aggregates.map((agg) => {
      const matchingCount = Number(agg.matchingCount);
      totalMatchingOpenings += matchingCount;
      return {
        boardId: agg.boardId,
        boardUrl: agg.boardUrl,
        matchingCount,
        matchingSweCount: Number(agg.matchingSweCount),
        newestMatchAt: BoardOpeningsQuery.isoOf(
          agg.newestMatchAt === null ? null : Number(agg.newestMatchAt),
        ),
        workplaces: matchWorkplacesOf(agg),
        paySummary: agg.swePay ?? agg.anyPay ?? '',
        sampleOpenings: samplesByBoard.get(agg.boardId) ?? [],
      };
    });

    return {
      indexedBoards: indexTotals.indexedBoards,
      indexedOpenings: indexTotals.totalOpenings,
      indexedSweOpenings: indexTotals.sweOpenings,
      totalMatchingOpenings,
      indexedBoardIds,
      matches,
    };
  });
}
