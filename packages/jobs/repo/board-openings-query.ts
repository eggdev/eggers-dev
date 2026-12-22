import type { BoardSearchQuery, OpeningSortColumn } from '@repo/jobs/contract/board-search';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import { ftsTokens } from '@repo/jobs/repo/fts';
import * as Rows from '@repo/jobs/repo/rows-boards';
import type { BoardOpeningRow } from '@repo/jobs/repo/rows-boards';
import * as Sql from '@repo/jobs/repo/sql';
import type { DirectoryBoard } from '@repo/jobs/service/directory-boards';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

const dayMs = 86_400_000;
const defaultPageSize = 25;
const postedWindowMs = new Map([
  ['24h', dayMs],
  ['7d', 7 * dayMs],
  ['14d', 14 * dayMs],
  ['30d', 30 * dayMs],
]);

export function isoOf(value: Date | number | null | undefined): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  return '';
}

export function buildOpeningWhere(
  organizationId: string,
  query: BoardSearchQuery,
  directoryBoards: ReadonlyArray<DirectoryBoard>,
  now: number,
) {
  const clauses = [BoardOpenings.activeOpeningCondition];
  const params: (string | number)[] = [organizationId, now];
  if (query.boardId?.trim()) {
    clauses.push('board_id = ?');
    params.push(query.boardId.trim());
  }
  if (query.softwareOnly) {
    clauses.push('is_software = 1');
  }
  if (query.workplace && query.workplace !== 'all') {
    clauses.push('workplace = ?');
    params.push(query.workplace);
  }
  if (query.hasPay) {
    clauses.push("trim(pay) <> ''");
  }
  const postedWindow = postedWindowMs.get(query.posted ?? '');
  if (postedWindow) {
    clauses.push('posted_at BETWEEN ? AND ?');
    params.push(now - postedWindow, now);
  }
  if (query.size && query.size !== 'all') {
    const unknown = query.size === 'unknown';
    const ids = directoryBoards
      .filter((board) => (unknown ? board.sizeBand !== 'unknown' : board.sizeBand === query.size))
      .map((board) => board.key);
    if (ids.length > 0) {
      clauses.push(`board_id ${unknown ? 'NOT IN' : 'IN'} (SELECT value FROM json_each(?))`);
      params.push(SyncDb.jsonListParam(ids));
    } else if (!unknown) {
      return null;
    }
  }
  for (const token of ftsTokens(query.q ?? '')) {
    const word = token.slice(1, -2);
    const metadataMatches = directoryBoards
      .filter((entry) =>
        `${entry.company} ${entry.domain} ${entry.headquarters} ${entry.sector} ${entry.board.provider} ${entry.key}`
          .toLowerCase()
          .includes(word),
      )
      .map((entry) => entry.key);
    const match = `rowid IN (
      SELECT rowid FROM jobs_board_openings_fts WHERE jobs_board_openings_fts MATCH ? AND organization_id = ?
    )`;
    params.push(token, organizationId);
    if (metadataMatches.length > 0) {
      clauses.push(`(${match} OR board_id IN (SELECT value FROM json_each(?)))`);
      params.push(SyncDb.jsonListParam(metadataMatches));
    } else {
      clauses.push(match);
    }
  }
  return { sql: clauses.join(' AND '), params };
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
  const direction = dir === 'asc' ? 'ASC' : 'DESC';
  if (sort === 'company') {
    return `lower(company_name) ${direction}, lower(title), board_id, posting_id`;
  }
  if (sort === 'title') {
    return `lower(title) ${direction}, lower(company_name), board_id, posting_id`;
  }
  return `posted_at IS NULL, posted_at ${direction}, checked_at DESC, lower(title), board_id, posting_id`;
}

export function boundedPageSize(query: BoardSearchQuery): number {
  const cap = query.boardId?.trim() ? 500 : 50;
  const requested = query.pageSize ?? defaultPageSize;
  return Math.max(1, Math.min(cap, Math.trunc(requested)));
}

export function selectPaySortedPage(
  db: SyncDb.SqlDatabase,
  where: NonNullable<ReturnType<typeof buildOpeningWhere>>,
  dir: 'asc' | 'desc',
  offset: number,
  pageSize: number,
) {
  return Effect.gen(function* () {
    const priced = yield* db.unsafe<{
      boardId: string;
      postingId: string;
      pay: string;
      title: string;
    }>(
      `SELECT board_id AS boardId, posting_id AS postingId, pay, title
       FROM jobs_board_openings WHERE ${where.sql} AND trim(pay) <> ''`,
      where.params,
    );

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
      const fullPriced = yield* Sql.rows(
        db,
        Rows.decodeBoardOpeningRow,
        `SELECT * FROM jobs_board_openings WHERE ${where.sql}
         AND (board_id || char(9) || posting_id) IN (SELECT value FROM json_each(?))`,
        [...where.params, SyncDb.jsonListParam(selectedKeys)],
      );
      for (const row of fullPriced) {
        pricedByKey.set(`${row.boardId}\t${row.postingId}`, row);
      }
    }
    const pageRows: BoardOpeningRow[] = selectedKeys
      .map((key) => pricedByKey.get(key))
      .filter((row): row is BoardOpeningRow => row !== undefined);
    const remaining = pageSize - pageRows.length;
    if (remaining > 0) {
      const blankOffset = Math.max(0, offset - sortedPriced.length);
      const unpriced = yield* Sql.rows(
        db,
        Rows.decodeBoardOpeningRow,
        `SELECT * FROM jobs_board_openings WHERE ${where.sql} AND trim(pay) = ''
         ORDER BY ${openingOrderBy('newest', 'desc')} LIMIT ? OFFSET ?`,
        [...where.params, remaining, blankOffset],
      );
      pageRows.push(...unpriced);
    }
    return pageRows;
  });
}
