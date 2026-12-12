import type { BoardSearchQuery, OpeningSortColumn } from '@repo/jobs/contract/board-search';
import { activeOpeningCondition } from '@repo/jobs/repo/board-openings';
import { jobsBoardOpenings } from '@repo/jobs/repo/board-openings-schema';
import type { BoardOpeningRow } from '@repo/jobs/repo/board-openings-schema';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import { inJson } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { and, asc, desc, eq, gte, isNotNull, lte, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { Effect } from 'effect';

const dayMs = 86_400_000;
const defaultPageSize = 25;
const maxSearchWords = 8;

const postedWindowMs: Record<string, number> = {
  '24h': dayMs,
  '7d': 7 * dayMs,
  '14d': 14 * dayMs,
  '30d': 30 * dayMs,
};

function escapeLike(term: string): string {
  return term.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

export function isoOf(value: Date | number | null | undefined): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  return '';
}

function queryWords(raw: string | undefined): Array<string> {
  if (!raw?.trim()) {
    return [];
  }
  const seen = new Set<string>();
  const words: Array<string> = [];
  for (const part of raw.trim().toLowerCase().split(/\s+/u)) {
    if (part && !seen.has(part)) {
      seen.add(part);
      words.push(part);
      if (words.length >= maxSearchWords) {
        break;
      }
    }
  }
  return words;
}

function metaMatchedBoardIds(
  word: string,
  directoryBoards: ReadonlyArray<DirectoryBoard>,
): Array<string> {
  return directoryBoards
    .filter((entry) =>
      `${entry.company} ${entry.domain} ${entry.headquarters} ${entry.sector} ${entry.board.provider}`
        .toLowerCase()
        .includes(word),
    )
    .map((entry) => entry.key);
}

function sizePredicate(
  size: string,
  directoryBoards: ReadonlyArray<DirectoryBoard>,
): SQL | null | undefined {
  if (size === 'unknown') {
    const knownIds = directoryBoards
      .filter((entry) => entry.sizeBand !== 'unknown')
      .map((entry) => entry.key);
    return knownIds.length > 0
      ? sql`${jobsBoardOpenings.boardId} not in (select value from json_each(${JSON.stringify(knownIds)}))`
      : undefined;
  }
  const sizeIds = directoryBoards
    .filter((entry) => entry.sizeBand === size)
    .map((entry) => entry.key);
  return sizeIds.length > 0 ? inJson(jobsBoardOpenings.boardId, sizeIds) : null;
}

function textSearchPredicates(
  rawQuery: string | undefined,
  directoryBoards: ReadonlyArray<DirectoryBoard>,
): Array<SQL> {
  const predicates: Array<SQL> = [];
  for (const word of queryWords(rawQuery)) {
    const pattern = `%${escapeLike(word)}%`;
    const rowLike = sql`lower(${jobsBoardOpenings.title} || ' ' || ${jobsBoardOpenings.companyName} || ' ' || ${jobsBoardOpenings.department} || ' ' || ${jobsBoardOpenings.place} || ' ' || ${jobsBoardOpenings.workplace} || ' ' || ${jobsBoardOpenings.boardId}) like ${pattern} escape '\\'`;
    const metaIds = metaMatchedBoardIds(word, directoryBoards);
    predicates.push(
      metaIds.length > 0
        ? sql`(${rowLike} or ${inJson(jobsBoardOpenings.boardId, metaIds)})`
        : rowLike,
    );
  }
  return predicates;
}

/** Builds Drizzle SQL predicates for an indexed openings search; returns `null` if impossible. */
export function buildOpeningWhere(
  organizationId: string,
  query: BoardSearchQuery,
  directoryBoards: ReadonlyArray<DirectoryBoard>,
  now: number,
): SQL | null {
  const parts: Array<SQL> = [];
  const active = activeOpeningCondition(organizationId, now);
  if (active) {
    parts.push(active);
  }
  if (query.boardId?.trim()) {
    parts.push(eq(jobsBoardOpenings.boardId, query.boardId.trim()));
  }
  if (query.softwareOnly) {
    parts.push(eq(jobsBoardOpenings.isSoftware, true));
  }
  if (query.workplace && query.workplace !== 'all') {
    parts.push(eq(jobsBoardOpenings.workplace, query.workplace));
  }
  if (query.hasPay) {
    parts.push(sql`trim(${jobsBoardOpenings.pay}) <> ''`);
  }
  if (query.posted && query.posted in postedWindowMs) {
    const cutoff = new Date(now - (postedWindowMs[query.posted] ?? 0));
    parts.push(
      isNotNull(jobsBoardOpenings.postedAt),
      gte(jobsBoardOpenings.postedAt, cutoff),
      lte(jobsBoardOpenings.postedAt, new Date(now)),
    );
  }
  if (query.size && query.size !== 'all') {
    const sized = sizePredicate(query.size, directoryBoards);
    if (sized === null) {
      return null;
    }
    if (sized) {
      parts.push(sized);
    }
  }
  parts.push(...textSearchPredicates(query.q, directoryBoards));
  return and(...parts) ?? null;
}

/** Parses highest pay figure from a pay display string (expanding `k`/`K` suffixes) for sorting. */
function numericPayKey(pay: string): number {
  const trimmed = pay.trim();
  if (!trimmed) {
    return -1;
  }
  let best = 0;
  for (const match of trimmed.matchAll(/(\d+(?:,\d+)*(?:\.\d+)?)\s*([kK])?/gu)) {
    const raw = Number((match[1] ?? '').replaceAll(',', ''));
    if (!Number.isFinite(raw)) {
      continue;
    }
    const scaled = match[2] ? raw * 1000 : raw;
    if (scaled > best) {
      best = scaled;
    }
  }
  return best;
}

export function openingOrderBy(sort: OpeningSortColumn, dir: 'asc' | 'desc') {
  const missingDateLast = sql`case when ${jobsBoardOpenings.postedAt} is null then 1 else 0 end asc`;
  const companyAsc = asc(sql`lower(${jobsBoardOpenings.companyName})`);
  const titleAsc = asc(sql`lower(${jobsBoardOpenings.title})`);
  if (sort === 'company') {
    const primary =
      dir === 'desc' ? desc(sql`lower(${jobsBoardOpenings.companyName})`) : companyAsc;
    return [primary, titleAsc, asc(jobsBoardOpenings.boardId), asc(jobsBoardOpenings.postingId)];
  }
  if (sort === 'title') {
    const primary = dir === 'desc' ? desc(sql`lower(${jobsBoardOpenings.title})`) : titleAsc;
    return [primary, companyAsc, asc(jobsBoardOpenings.boardId), asc(jobsBoardOpenings.postingId)];
  }
  const postedOrder =
    dir === 'asc' ? asc(jobsBoardOpenings.postedAt) : desc(jobsBoardOpenings.postedAt);
  return [
    missingDateLast,
    postedOrder,
    desc(jobsBoardOpenings.checkedAt),
    titleAsc,
    asc(jobsBoardOpenings.boardId),
    asc(jobsBoardOpenings.postingId),
  ];
}

export function boundedPageSize(query: BoardSearchQuery): number {
  const cap = query.boardId?.trim() ? 500 : 50;
  const requested = query.pageSize ?? defaultPageSize;
  return Math.max(1, Math.min(cap, Math.trunc(requested)));
}

export function selectPaySortedPage(
  db: DrizzleDatabase,
  where: SQL,
  dir: 'asc' | 'desc',
  offset: number,
  pageSize: number,
) {
  return Effect.gen(function* () {
    const priced = yield* db
      .select({
        boardId: jobsBoardOpenings.boardId,
        postingId: jobsBoardOpenings.postingId,
        pay: jobsBoardOpenings.pay,
        title: jobsBoardOpenings.title,
      })
      .from(jobsBoardOpenings)
      .where(and(where, sql`trim(${jobsBoardOpenings.pay}) <> ''`));

    const sortedPriced = priced.toSorted((a, b) => {
      const left = numericPayKey(a.pay);
      const right = numericPayKey(b.pay);
      if (left !== right) {
        return dir === 'asc' ? left - right : right - left;
      }
      return (
        a.pay.localeCompare(b.pay) ||
        a.title.localeCompare(b.title) ||
        a.boardId.localeCompare(b.boardId) ||
        a.postingId.localeCompare(b.postingId)
      );
    });

    const selectedKeys = sortedPriced
      .slice(offset, offset + pageSize)
      .map((item) => `${item.boardId}\t${item.postingId}`);
    const pricedByKey = new Map<string, BoardOpeningRow>();
    if (selectedKeys.length > 0) {
      const fullPriced = yield* db
        .select()
        .from(jobsBoardOpenings)
        .where(
          and(
            where,
            inJson(
              sql`(${jobsBoardOpenings.boardId} || char(9) || ${jobsBoardOpenings.postingId})`,
              selectedKeys,
            ),
          ),
        );
      for (const row of fullPriced) {
        pricedByKey.set(`${row.boardId}\t${row.postingId}`, row);
      }
    }
    const pageRows: Array<BoardOpeningRow> = selectedKeys
      .map((key) => pricedByKey.get(key))
      .filter((row): row is BoardOpeningRow => row !== undefined);
    const remaining = pageSize - pageRows.length;
    if (remaining > 0) {
      const blankOffset = Math.max(0, offset - sortedPriced.length);
      const unpriced = yield* db
        .select()
        .from(jobsBoardOpenings)
        .where(and(where, sql`trim(${jobsBoardOpenings.pay}) = ''`))
        .orderBy(...openingOrderBy('newest', 'desc'))
        .limit(remaining)
        .offset(blankOffset);
      pageRows.push(...unpriced);
    }
    return pageRows;
  });
}
