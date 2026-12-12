import { workplaces } from '@repo/jobs/contract/applications';
import type {
  BoardCompanySearchResult,
  BoardOpeningSearchResult,
  BoardSearchQuery,
  CompanyMatchSample,
  CompanyOpeningMatch,
  IndexedOpening,
  OpeningSortColumn,
} from '@repo/jobs/contract/board-search';
import { nameKeyOf } from '@repo/jobs/contract/dedupe';
import { activeOpeningCondition, boardIndexCounts } from '@repo/jobs/repo/board-openings';
import {
  boundedPageSize,
  buildOpeningWhere,
  isoOf,
  openingOrderBy,
  selectPaySortedPage,
} from '@repo/jobs/repo/board-openings-query';
import { jobsBoardOpenings } from '@repo/jobs/repo/board-openings-schema';
import type { BoardOpeningRow } from '@repo/jobs/repo/board-openings-schema';
import { jobsBoardSummaries } from '@repo/jobs/repo/schema';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import { inJson } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { and, eq, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { Effect } from 'effect';

function resolveOpeningUniqueness(
  db: DrizzleDatabase,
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
      rows.map((row) => nameKeyOf(row.companyName, 'role')).filter(Boolean),
    );
    const pageUrls = [...new Set(rows.map((row) => row.url).filter(Boolean))];
    const activeBoards = yield* db
      .selectDistinct({
        boardId: jobsBoardOpenings.boardId,
        companyName: jobsBoardOpenings.companyName,
      })
      .from(jobsBoardOpenings)
      .where(activeOpeningCondition(organizationId, now));
    const relevantBoardIds = activeBoards
      .filter(
        (entry) =>
          pageBoardIds.has(entry.boardId) ||
          pageCompanyNorms.has(nameKeyOf(entry.companyName, 'role')),
      )
      .map((entry) => entry.boardId);

    const scopes: Array<SQL> = [];
    if (relevantBoardIds.length > 0) {
      scopes.push(inJson(jobsBoardOpenings.boardId, relevantBoardIds));
    }
    if (pageUrls.length > 0) {
      scopes.push(inJson(jobsBoardOpenings.url, pageUrls));
    }
    if (scopes.length === 0) {
      return { nameCounts, urlCounts };
    }
    const candidates = yield* db
      .select({
        companyName: jobsBoardOpenings.companyName,
        title: jobsBoardOpenings.title,
        url: jobsBoardOpenings.url,
      })
      .from(jobsBoardOpenings)
      .where(and(activeOpeningCondition(organizationId, now), or(...scopes)));

    for (const item of candidates) {
      const nameKey = nameKeyOf(item.companyName, item.title);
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
  const nameKey = nameKeyOf(row.companyName, row.title);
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
  db: DrizzleDatabase,
  where: NonNullable<ReturnType<typeof buildOpeningWhere>>,
  sort: OpeningSortColumn,
  dir: 'asc' | 'desc',
  offset: number,
  pageSize: number,
) {
  if (sort === 'pay') {
    return selectPaySortedPage(db, where, dir, offset, pageSize);
  }
  return db
    .select()
    .from(jobsBoardOpenings)
    .where(where)
    .orderBy(...openingOrderBy(sort, dir))
    .limit(pageSize)
    .offset(offset);
}

/** Searches and paginates active indexed openings across all boards for `organizationId`. */
export function queryBoardOpenings(
  db: DrizzleDatabase,
  organizationId: string,
  query: BoardSearchQuery,
  directoryBoards: ReadonlyArray<DirectoryBoard>,
  now: number,
): Effect.Effect<BoardOpeningSearchResult, unknown> {
  const pageSize = boundedPageSize(query);
  const requestedPage = Math.max(0, Math.trunc(query.page ?? 0));
  const sort: OpeningSortColumn = query.sort ?? 'newest';
  const dir: 'asc' | 'desc' =
    query.dir ?? (sort === 'company' || sort === 'title' ? 'asc' : 'desc');
  const where = buildOpeningWhere(organizationId, query, directoryBoards, now);

  return Effect.gen(function* () {
    const indexTotals = yield* boardIndexCounts(db, organizationId, now);
    if (!where) {
      return {
        total: 0,
        totalBoards: 0,
        indexedBoards: indexTotals.indexedBoards,
        indexedOpenings: indexTotals.totalOpenings,
        indexedSweOpenings: indexTotals.sweOpenings,
        page: 0,
        pageSize,
        openings: [],
      };
    }
    const countsRows = yield* db
      .select({
        total: sql<number>`count(*)`,
        totalBoards: sql<number>`count(distinct ${jobsBoardOpenings.boardId})`,
      })
      .from(jobsBoardOpenings)
      .where(where);
    const total = Number(countsRows[0]?.total ?? 0);
    const totalBoards = Number(countsRows[0]?.totalBoards ?? 0);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount - 1);
    const offset = page * pageSize;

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
      openings: rows.map((row) => rowToIndexedOpening(row, nameCounts, urlCounts)),
    };
  });
}

function matchWorkplacesOf(agg: {
  readonly hasRemote: number;
  readonly hasHybrid: number;
  readonly hasOnsite: number;
}) {
  return workplaces.filter((place) => {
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
  db: DrizzleDatabase,
  organizationId: string,
  query: BoardSearchQuery,
  directoryBoards: ReadonlyArray<DirectoryBoard>,
  now: number,
): Effect.Effect<BoardCompanySearchResult, unknown> {
  const where = buildOpeningWhere(organizationId, query, directoryBoards, now);

  return Effect.gen(function* () {
    const [indexTotals, summaryRows, boardRowsWithOpenings] = yield* Effect.all([
      boardIndexCounts(db, organizationId, now),
      db
        .select({ id: jobsBoardSummaries.id, totalOpenings: jobsBoardSummaries.totalOpenings })
        .from(jobsBoardSummaries)
        .where(eq(jobsBoardSummaries.organizationId, organizationId)),
      db
        .selectDistinct({ boardId: jobsBoardOpenings.boardId })
        .from(jobsBoardOpenings)
        .where(eq(jobsBoardOpenings.organizationId, organizationId)),
    ]);

    const presentSet = new Set(boardRowsWithOpenings.map((row) => row.boardId));
    // Pre-migration summaries with totalOpenings > 0 lack `jobs_board_openings` rows; keep them out until re-indexed.
    const indexedBoardIds = summaryRows
      .filter((row) => row.totalOpenings === 0 || presentSet.has(row.id))
      .map((row) => row.id);

    if (!where || presentSet.size === 0) {
      return {
        indexedBoards: indexTotals.indexedBoards,
        indexedOpenings: indexTotals.totalOpenings,
        indexedSweOpenings: indexTotals.sweOpenings,
        totalMatchingOpenings: 0,
        indexedBoardIds,
        matches: [],
      };
    }

    const aggregates = yield* db
      .select({
        boardId: jobsBoardOpenings.boardId,
        boardUrl: sql<string>`max(${jobsBoardOpenings.boardUrl})`,
        matchingCount: sql<number>`count(*)`,
        matchingSweCount: sql<number>`coalesce(sum(case when ${jobsBoardOpenings.isSoftware} = 1 then 1 else 0 end), 0)`,
        newestMatchAt: sql<
          number | null
        >`max(case when ${jobsBoardOpenings.postedAt} is not null and ${jobsBoardOpenings.postedAt} <= ${now} then ${jobsBoardOpenings.postedAt} else null end)`,
        hasRemote: sql<number>`max(case when ${jobsBoardOpenings.workplace} = 'Remote' then 1 else 0 end)`,
        hasHybrid: sql<number>`max(case when ${jobsBoardOpenings.workplace} = 'Hybrid' then 1 else 0 end)`,
        hasOnsite: sql<number>`max(case when ${jobsBoardOpenings.workplace} = 'On-site' then 1 else 0 end)`,
        swePay: sql<
          string | null
        >`max(case when ${jobsBoardOpenings.isSoftware} = 1 and trim(${jobsBoardOpenings.pay}) <> '' then ${jobsBoardOpenings.pay} else null end)`,
        anyPay: sql<
          string | null
        >`max(case when trim(${jobsBoardOpenings.pay}) <> '' then ${jobsBoardOpenings.pay} else null end)`,
      })
      .from(jobsBoardOpenings)
      .where(where)
      .groupBy(jobsBoardOpenings.boardId);

    const ranked = db
      .select({
        boardId: jobsBoardOpenings.boardId,
        postingId: jobsBoardOpenings.postingId,
        title: jobsBoardOpenings.title,
        place: jobsBoardOpenings.place,
        workplace: jobsBoardOpenings.workplace,
        postedAt: jobsBoardOpenings.postedAt,
        pay: jobsBoardOpenings.pay,
        url: jobsBoardOpenings.url,
        isSoftware: jobsBoardOpenings.isSoftware,
        rn: sql<number>`row_number() over (partition by ${jobsBoardOpenings.boardId} order by case when ${jobsBoardOpenings.postedAt} is null then 1 else 0 end asc, ${jobsBoardOpenings.postedAt} desc, ${jobsBoardOpenings.isSoftware} desc, lower(${jobsBoardOpenings.title}) asc, ${jobsBoardOpenings.postingId} asc)`.as(
          'rn',
        ),
      })
      .from(jobsBoardOpenings)
      .where(where)
      .as('ranked_openings');

    const sampleRows =
      aggregates.length === 0
        ? []
        : yield* db
            .select()
            .from(ranked)
            .where(sql`${ranked.rn} <= 3`)
            .orderBy(ranked.boardId, ranked.rn);

    const samplesByBoard = new Map<string, Array<CompanyMatchSample>>();
    for (const row of sampleRows) {
      const list = samplesByBoard.get(row.boardId) ?? [];
      list.push({
        id: row.postingId,
        title: row.title,
        place: row.place,
        workplace: row.workplace,
        postedAt: isoOf(row.postedAt),
        pay: row.pay,
        url: row.url,
        isSoftware: Boolean(row.isSoftware),
      });
      samplesByBoard.set(row.boardId, list);
    }

    let totalMatchingOpenings = 0;
    const matches: Array<CompanyOpeningMatch> = aggregates.map((agg) => {
      const matchingCount = Number(agg.matchingCount);
      totalMatchingOpenings += matchingCount;
      return {
        boardId: agg.boardId,
        boardUrl: agg.boardUrl,
        matchingCount,
        matchingSweCount: Number(agg.matchingSweCount),
        newestMatchAt: isoOf(agg.newestMatchAt === null ? null : Number(agg.newestMatchAt)),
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
