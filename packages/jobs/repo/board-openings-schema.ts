import type { BoardIndexProblem } from '@repo/jobs/contract/board-index';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const at = (name: string) => integer(name, { mode: 'timestamp_ms' });
const flag = (name: string) => integer(name, { mode: 'boolean' });

/**
 * Server-side indexed active openings across supported ATS boards, stored per
 * organization for fast filtering and full-text search without WebSocket sync bloat.
 */
export const jobsBoardOpenings = sqliteTable(
  'jobs_board_openings',
  {
    organizationId: text('organization_id').notNull(),
    boardId: text('board_id').notNull(),
    postingId: text('posting_id').notNull(),
    boardUrl: text('board_url').notNull(),
    companyName: text('company_name').notNull().default(''),
    title: text('title').notNull().default(''),
    department: text('department').notNull().default(''),
    place: text('place').notNull().default(''),
    workplace: text('workplace').notNull().default(''),
    postedAt: at('posted_at'),
    closesAt: at('closes_at'),
    pay: text('pay').notNull().default(''),
    url: text('url').notNull().default(''),
    isSoftware: flag('is_software').notNull().default(false),
    checkedAt: at('checked_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.boardId, table.postingId] }),
    index('jobs_board_openings_org_swe_posted').on(
      table.organizationId,
      table.isSoftware,
      table.postedAt,
    ),
    index('jobs_board_openings_org_board').on(table.organizationId, table.boardId),
    index('jobs_board_openings_org_workplace').on(table.organizationId, table.workplace),
  ],
);
export type BoardOpeningRow = typeof jobsBoardOpenings.$inferSelect;

/**
 * Batched sweep cursor and synced counts for indexing all directory ATS boards.
 * One row per organization (`id = 'directory'`).
 */
export const jobsBoardIndex = sqliteTable(
  'jobs_board_index',
  {
    id: text('id').notNull(),
    organizationId: text('organization_id').notNull(),
    enabled: flag('enabled').notNull().default(true),
    running: flag('running').notNull().default(false),
    cursor: text('cursor').notNull().default(''),
    indexedBoards: integer('indexed_boards').notNull().default(0),
    totalBoards: integer('total_boards').notNull().default(0),
    totalOpenings: integer('total_openings').notNull().default(0),
    sweOpenings: integer('swe_openings').notNull().default(0),
    lastRunAt: at('last_run_at'),
    cycleStartedAt: at('cycle_started_at'),
    cycleFinishedAt: at('cycle_finished_at'),
    problem: text('problem').$type<BoardIndexProblem>().notNull().default(''),
    updatedAt: at('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.id] })],
);
export type BoardIndexRow = typeof jobsBoardIndex.$inferSelect;
