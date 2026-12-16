import { applicationLimits, workplaces } from '@repo/jobs/contract/applications';
import type { Workplace } from '@repo/jobs/contract/applications';
import {
  boardIndexId,
  boardIndexProblems,
  boardIndexRecord,
} from '@repo/jobs/contract/board-index';
import type { BoardIndex } from '@repo/jobs/contract/board-index';
import {
  boardSummaryKeyOf,
  boardSummaryLimits,
  summarizeOpenings,
} from '@repo/jobs/contract/board-summaries';
import { postingUrlOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { jobsLimits } from '@repo/jobs/contract/jobs';
import { isSoftwareRole } from '@repo/jobs/contract/software-roles';
import { jobsBoardIndex, jobsBoardOpenings } from '@repo/jobs/repo/board-openings-schema';
import type { BoardIndexRow, BoardOpeningRow } from '@repo/jobs/repo/board-openings-schema';
import {
  boardSummaryChange,
  boardSummaryToRow,
  saveBoardSummary,
} from '@repo/jobs/repo/board-summaries';
import { jobsBoardSummaries } from '@repo/jobs/repo/schema';
import { upsertChange } from '@repo/sync/contract/change';
import { inChunks, rowsPerInsert } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, exists, getTableName, gt, isNull, or, sql } from 'drizzle-orm';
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
  return workplaces.find((item) => item === value) ?? '';
}

function oneOf<const Values extends ReadonlyArray<string>>(
  values: Values,
  value: string,
): Values[number] {
  return values.find((item) => item === value) ?? values[0];
}

/** Filters out expired or unidentifiable openings and deduplicates by `postingId`. */
export function dedupeActiveOpenings<T extends IndexableOpening>(
  openings: ReadonlyArray<T>,
  now: number,
): Array<T> {
  const seen = new Set<string>();
  const active: Array<T> = [];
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
export function activeOpeningCondition(organizationId: string, now: number) {
  return and(
    eq(jobsBoardOpenings.organizationId, organizationId),
    or(isNull(jobsBoardOpenings.closesAt), gt(jobsBoardOpenings.closesAt, new Date(now))),
  );
}

/**
 * Replaces the indexed openings for one board inside an accepted board-summary write.
 * Callers must only invoke this when `saveBoardSummary` accepted the write (`!== null`),
 * ensuring stale async board reads cannot overwrite fresher openings.
 */
export function replaceBoardOpenings(
  db: DrizzleDatabase,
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
  const boardId = boardSummaryKeyOf(params.board);
  const companyName =
    params.companyName.trim().slice(0, jobsLimits.company) ||
    params.board.name.slice(0, jobsLimits.company);
  const boardUrl = params.boardUrl.slice(0, boardSummaryLimits.boardUrl);
  const rows: Array<BoardOpeningRow> = dedupeActiveOpenings(params.openings, params.now).map(
    (opening) => {
      const postingId = opening.postingId.trim();
      const rawUrl = opening.url.trim() || postingUrlOf(params.board, postingId);
      return {
        organizationId: params.organizationId,
        boardId,
        postingId,
        boardUrl,
        companyName,
        title: opening.title.trim().slice(0, jobsLimits.title),
        department: opening.department.trim().slice(0, applicationLimits.department),
        place: opening.place.trim().slice(0, jobsLimits.place),
        workplace: workplaceOf(opening.workplace),
        postedAt: dateOrNull(opening.postedAt),
        closesAt: dateOrNull(opening.closesAt),
        pay: (opening.pay ?? '').trim().slice(0, applicationLimits.pay),
        url: rawUrl.slice(0, jobsLimits.link),
        isSoftware: isSoftwareRole(opening.title, opening.department),
        checkedAt: params.checkedAt,
      };
    },
  );
  return Effect.gen(function* () {
    yield* db
      .delete(jobsBoardOpenings)
      .where(
        and(
          eq(jobsBoardOpenings.organizationId, params.organizationId),
          eq(jobsBoardOpenings.boardId, boardId),
        ),
      );
    if (rows.length > 0) {
      yield* inChunks(rows, rowsPerInsert(jobsBoardOpenings), (chunk) =>
        db.insert(jobsBoardOpenings).values([...chunk]),
      );
    }
    return rows.length;
  });
}

/** Exact board, opening, and SWE opening counts currently indexed for one organization. */
export function boardIndexCounts(db: DrizzleDatabase, organizationId: string, now: number) {
  return Effect.all({
    summaries: db
      .select({ count: sql<number>`count(*)` })
      .from(jobsBoardSummaries)
      .where(
        and(
          eq(jobsBoardSummaries.organizationId, organizationId),
          or(
            eq(jobsBoardSummaries.totalOpenings, 0),
            exists(
              db
                .select({ one: sql`1` })
                .from(jobsBoardOpenings)
                .where(
                  and(
                    eq(jobsBoardOpenings.organizationId, jobsBoardSummaries.organizationId),
                    eq(jobsBoardOpenings.boardId, jobsBoardSummaries.id),
                  ),
                ),
            ),
          ),
        ),
      ),
    openings: db
      .select({
        total: sql<number>`count(*)`,
        swe: sql<number>`coalesce(sum(case when ${jobsBoardOpenings.isSoftware} = 1 then 1 else 0 end), 0)`,
      })
      .from(jobsBoardOpenings)
      .where(activeOpeningCondition(organizationId, now)),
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
    problem: oneOf(boardIndexProblems, row.problem),
  };
}

export const boardIndexChange = (row: BoardIndexRow) =>
  upsertChange(boardIndexRecord, boardIndexToRecord(row), {
    organizationId: row.organizationId,
  });

export function blankBoardIndexRow(
  organizationId: string,
  totalBoards: number,
  at: Date,
): BoardIndexRow {
  return {
    id: boardIndexId,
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

export function findBoardIndex(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsBoardIndex)
    .where(
      and(eq(jobsBoardIndex.organizationId, organizationId), eq(jobsBoardIndex.id, boardIndexId)),
    )
    .pipe(Effect.map((rows) => rows[0]));
}

export function saveBoardIndex(db: DrizzleDatabase, row: BoardIndexRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsBoardIndex)
    .values(row)
    .onConflictDoUpdate({
      target: [jobsBoardIndex.organizationId, jobsBoardIndex.id],
      set: fields,
    })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsBoardIndex))));
}

/** Organizations with directory indexing enabled for scheduled background sweeps. */
export function enabledBoardIndexOrganizations(db: DrizzleDatabase) {
  return db
    .selectDistinct({ organizationId: jobsBoardIndex.organizationId })
    .from(jobsBoardIndex)
    .where(and(eq(jobsBoardIndex.id, boardIndexId), eq(jobsBoardIndex.enabled, true)))
    .pipe(Effect.map((rows) => rows.map((row) => row.organizationId)));
}

/** Recomputes aggregate counts on `jobs_board_index` when directory indexing has been initialized. */
export function refreshBoardIndex(db: DrizzleDatabase, organizationId: string, at: Date) {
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
  db: DrizzleDatabase,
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
    const summary = summarizeOpenings(
      boardSummaryKeyOf(params.board),
      params.boardUrl,
      params.openings,
      params.at.toISOString(),
      params.at.getTime(),
    );
    const savedSummary = yield* saveBoardSummary(
      db,
      boardSummaryToRow(summary, params.organizationId),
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
    const written = [boardSummaryChange(savedSummary)];
    const indexChange = yield* refreshBoardIndex(db, params.organizationId, params.at);
    if (indexChange) {
      written.push(indexChange);
    }
    return written;
  });
}
