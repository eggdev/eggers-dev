import * as Applications from '@repo/jobs/contract/applications';
import type { Workplace } from '@repo/jobs/contract/applications';
import * as BoardIndexModule from '@repo/jobs/contract/board-index';
import type { BoardIndex } from '@repo/jobs/contract/board-index';
import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import { isSoftwareRole } from '@repo/jobs/contract/software-roles';
import * as BoardSummariesModule from '@repo/jobs/repo/board-summaries';
import * as Rows from '@repo/jobs/repo/rows-boards';
import type { BoardIndexRow, BoardOpeningRow } from '@repo/jobs/repo/rows-boards';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import type * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export type IndexableOpening = {
  readonly postingId: string;
  readonly title: string;
  readonly place: string;
  readonly department: string;
  readonly workplace: string;
  readonly postedAt: string;
  readonly closesAt?: string | null;
  readonly pay?: string | null;
  readonly url: string;
};

const iso = (date: Date | null) => (date ? date.toISOString() : '');

function dateOrNull(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed) : null;
}

function workplaceOf(value: string): Workplace | '' {
  return Applications.workplaces.find((item) => item === value) ?? '';
}

function oneOf<const Values extends readonly [string, ...string[]]>(
  values: Values,
  value: string,
): Values[number] {
  return values.find((item) => item === value) ?? values[0];
}

/** Filters out expired or unidentifiable openings and deduplicates by `postingId`. */
export function dedupeActiveOpenings<T extends IndexableOpening>(
  openings: ReadonlyArray<T>,
  now: number,
): T[] {
  const seen = new Set<string>();
  const active: T[] = [];
  for (const opening of openings) {
    const id = opening.postingId.trim();
    const title = opening.title.trim();
    if (!id || !title || seen.has(id)) {
      continue;
    }
    if (opening.closesAt) {
      const closes = Date.parse(opening.closesAt);
      if (Number.isFinite(closes) && closes <= now) {
        continue;
      }
    }
    seen.add(id);
    active.push(opening);
  }
  return active;
}

/** SQLite predicate matching non-expired openings belonging to `organizationId`. */
export const activeOpeningCondition =
  'organization_id = ? AND (closes_at IS NULL OR closes_at > ?)';

/**
 * Replaces the indexed openings for one board inside an accepted board-summary write.
 * Callers must only invoke this when `saveBoardSummary` accepted the write (`!== null`),
 * ensuring stale async board reads cannot overwrite fresher openings.
 */
export function replaceBoardOpenings(
  db: SyncDb.SqlDatabase,
  params: {
    readonly organizationId: string;
    readonly board: Board;
    readonly boardUrl: string;
    readonly companyName: string;
    readonly openings: ReadonlyArray<IndexableOpening>;
    readonly checkedAt: Date;
    readonly now: number;
  },
) {
  const boardId = BoardSummaries.boardSummaryKeyOf(params.board);
  const companyName =
    params.companyName.trim().slice(0, Jobs.jobsLimits.company) ||
    params.board.name.slice(0, Jobs.jobsLimits.company);
  const boardUrl = params.boardUrl.slice(0, BoardSummaries.boardSummaryLimits.boardUrl);
  const rows: BoardOpeningRow[] = dedupeActiveOpenings(params.openings, params.now).map(
    (opening) => {
      const postingId = opening.postingId.trim();
      const rawUrl = opening.url.trim() || Boards.postingUrlOf(params.board, postingId);
      return {
        organizationId: params.organizationId,
        boardId,
        postingId,
        boardUrl,
        companyName,
        title: opening.title.trim().slice(0, Jobs.jobsLimits.title),
        department: opening.department.trim().slice(0, Applications.applicationLimits.department),
        place: opening.place.trim().slice(0, Jobs.jobsLimits.place),
        workplace: workplaceOf(opening.workplace),
        postedAt: dateOrNull(opening.postedAt),
        closesAt: dateOrNull(opening.closesAt),
        pay: (opening.pay ?? '').trim().slice(0, Applications.applicationLimits.pay),
        url: rawUrl.slice(0, Jobs.jobsLimits.link),
        isSoftware: isSoftwareRole(opening.title, opening.department),
        checkedAt: params.checkedAt,
      };
    },
  );
  return Effect.gen(function* () {
    yield* db.unsafe('DELETE FROM jobs_board_openings WHERE organization_id = ? AND board_id = ?', [
      params.organizationId,
      boardId,
    ]);
    yield* Sql.insertBatch(db, 'jobs_board_openings', rows.map(Rows.encodeBoardOpeningRow));
    return rows.length;
  });
}

/** Exact board, opening, and SWE opening counts currently indexed for one organization. */
export function boardIndexCounts(db: SyncDb.SqlDatabase, organizationId: string, now: number) {
  return Effect.all({
    summaries: db.unsafe<{ count: number }>(
      `SELECT count(*) AS count FROM jobs_board_summaries s WHERE s.organization_id = ?
         AND (s.total_openings = 0 OR EXISTS (
           SELECT 1 FROM jobs_board_openings o WHERE o.organization_id = s.organization_id AND o.board_id = s.id
         ))`,
      [organizationId],
    ),
    openings: db.unsafe<{ total: number; swe: number }>(
      `SELECT a.total + b.total AS total, a.swe + b.swe AS swe
       FROM
         (SELECT count(*) AS total, coalesce(sum(is_software), 0) AS swe FROM jobs_board_openings
          WHERE organization_id = ? AND closes_at IS NULL) a,
         (SELECT count(*) AS total, coalesce(sum(is_software), 0) AS swe FROM jobs_board_openings
          WHERE organization_id = ? AND closes_at > ?) b`,
      [organizationId, organizationId, now],
    ),
  }).pipe(
    Effect.map(({ summaries, openings }) => ({
      indexedBoards: Number(summaries[0]?.count ?? 0),
      totalOpenings: Number(openings[0]?.total ?? 0),
      sweOpenings: Number(openings[0]?.swe ?? 0),
    })),
  );
}

function boardIndexToRecord(row: BoardIndexRow): BoardIndex {
  return {
    id: row.id,
    running: row.running,
    indexedBoards: row.indexedBoards,
    totalBoards: row.totalBoards,
    totalOpenings: row.totalOpenings,
    sweOpenings: row.sweOpenings,
    lastRunAt: iso(row.lastRunAt),
    cycleStartedAt: iso(row.cycleStartedAt),
    cycleFinishedAt: iso(row.cycleFinishedAt),
    problem: oneOf(BoardIndexModule.boardIndexProblems, row.problem),
  };
}

export const boardIndexChange = (row: BoardIndexRow) =>
  Change.upsertChange(BoardIndexModule.boardIndexRecord, boardIndexToRecord(row), {
    organizationId: row.organizationId,
  });

export function blankBoardIndexRow(
  organizationId: string,
  totalBoards: number,
  at: Date,
): BoardIndexRow {
  return {
    id: BoardIndexModule.boardIndexId,
    organizationId,
    enabled: true,
    running: false,
    cursor: '',
    indexedBoards: 0,
    totalBoards,
    totalOpenings: 0,
    sweOpenings: 0,
    lastRunAt: null,
    cycleStartedAt: null,
    cycleFinishedAt: null,
    problem: '',
    updatedAt: at,
  };
}

export function findBoardIndex(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeBoardIndexRow,
    'SELECT * FROM jobs_board_index WHERE organization_id = ? AND id = ?',
    [organizationId, BoardIndexModule.boardIndexId],
  ).pipe(Effect.map((rows) => rows[0]));
}

export function saveBoardIndex(db: SyncDb.SqlDatabase, row: BoardIndexRow) {
  return Sql.upsert(
    db,
    'jobs_board_index',
    Rows.decodeBoardIndexRow,
    Rows.encodeBoardIndexRow(row),
  ).pipe(Effect.flatMap(storedRow('jobs_board_index')));
}

/** Organizations with directory indexing enabled for scheduled background sweeps. */
export function enabledBoardIndexOrganizations(db: SyncDb.SqlDatabase) {
  return db
    .unsafe<{ organization_id: string }>(
      'SELECT organization_id FROM jobs_board_index WHERE id = ? AND enabled = 1',
      [BoardIndexModule.boardIndexId],
    )
    .pipe(Effect.map((rows) => rows.map((row) => row.organization_id)));
}

export function readBoardOpenings(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeBoardOpeningRow,
    'SELECT * FROM jobs_board_openings WHERE organization_id = ?',
    [organizationId],
  );
}

/** Recomputes aggregate counts on `jobs_board_index` when directory indexing has been initialized. */
export function refreshBoardIndex(db: SyncDb.SqlDatabase, organizationId: string, at: Date) {
  return Effect.gen(function* () {
    const currentIndex = yield* findBoardIndex(db, organizationId);
    if (!currentIndex) {
      return null;
    }
    const counts = yield* boardIndexCounts(db, organizationId, at.getTime());
    const updatedAt =
      at.getTime() >= currentIndex.updatedAt.getTime() ? at : currentIndex.updatedAt;
    const savedIndex = yield* saveBoardIndex(db, {
      ...currentIndex,
      indexedBoards: counts.indexedBoards,
      totalOpenings: counts.totalOpenings,
      sweOpenings: counts.sweOpenings,
      updatedAt,
    });
    return boardIndexChange(savedIndex);
  });
}

/** Saves a board's summary, indexed openings, and aggregate directory counts together. */
export function saveBoardSnapshot(
  db: SyncDb.SqlDatabase,
  params: {
    readonly organizationId: string;
    readonly board: Board;
    readonly boardUrl: string;
    readonly companyName: string;
    readonly openings: ReadonlyArray<IndexableOpening>;
    readonly at: Date;
  },
) {
  return Effect.gen(function* () {
    const summary = BoardSummaries.summarizeOpenings(
      BoardSummaries.boardSummaryKeyOf(params.board),
      params.boardUrl,
      params.openings,
      params.at.toISOString(),
      params.at.getTime(),
    );
    const savedSummary = yield* BoardSummariesModule.saveBoardSummary(
      db,
      BoardSummariesModule.boardSummaryToRow(summary, params.organizationId),
    );
    if (!savedSummary) {
      return [];
    }
    yield* replaceBoardOpenings(db, {
      organizationId: params.organizationId,
      board: params.board,
      boardUrl: params.boardUrl,
      companyName: params.companyName,
      openings: params.openings,
      checkedAt: params.at,
      now: params.at.getTime(),
    });
    const written = [BoardSummariesModule.boardSummaryChange(savedSummary)];
    const indexChange = yield* refreshBoardIndex(db, params.organizationId, params.at);
    if (indexChange) {
      written.push(indexChange);
    }
    return written;
  });
}
