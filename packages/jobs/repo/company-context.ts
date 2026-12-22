import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import type { BoardOpeningRow } from '@repo/jobs/repo/rows-boards';
import * as Rows from '@repo/jobs/repo/rows-boards';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import * as Sql from '@repo/jobs/repo/sql';
import type * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

const providers = new Set(['greenhouse', 'lever', 'ashby']);

function boardIdFromPostingKey(postingKey: string): string {
  const parts = postingKey.split(':');
  if (parts.length >= 3 && providers.has(parts[0] ?? '') && (parts[1] ?? '').trim() !== '') {
    return `${parts[0]}:${parts[1]}`;
  }
  return '';
}

function postingIdFromKey(postingKey: string): string {
  const parts = postingKey.split(':');
  return parts.length >= 3 && providers.has(parts[0] ?? '') ? parts.slice(2).join(':') : '';
}

function resolveBoardId(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  job: Pick<JobRow, 'postingKey' | 'url' | 'company'>,
  now: number,
) {
  const byUrl = job.url ? Boards.boardOf(job.url) : undefined;
  if (byUrl) {
    return Effect.succeed(BoardSummaries.boardSummaryKeyOf(byUrl));
  }
  const byKey = boardIdFromPostingKey(job.postingKey);
  if (byKey) {
    return Effect.succeed(byKey);
  }
  const name = job.company.trim().toLowerCase();
  if (!name) {
    return Effect.succeed('');
  }
  return db
    .unsafe<{ boardId: string }>(
      `SELECT DISTINCT board_id AS boardId FROM jobs_board_openings
     WHERE ${BoardOpenings.activeOpeningCondition} AND lower(trim(company_name)) = ? LIMIT 2`,
      [organizationId, now, name],
    )
    .pipe(Effect.map((rows) => (rows.length === 1 ? (rows[0]?.boardId ?? '') : '')));
}

const cleanLine = (value: string) => value.replaceAll(/\s+/gu, ' ').trim();

function isCleanOpening(row: BoardOpeningRow): boolean {
  const raw = PromptGuard.scanListingForInjections({
    company: row.companyName,
    title: row.title,
    department: row.department,
    posting: '',
  });
  if (raw.allAlerts.length > 0) {
    return false;
  }
  const normalized = PromptGuard.scanListingForInjections({
    company: cleanLine(row.companyName),
    title: cleanLine(row.title),
    department: cleanLine(row.department),
    posting: '',
  });
  return normalized.allAlerts.length === 0;
}

function summarizeOpeningsContext(
  rows: ReadonlyArray<BoardOpeningRow>,
  selfPostingId: string,
): string {
  const clean = rows.filter(isCleanOpening);
  if (clean.length === 0) {
    return '';
  }
  const sweCount = clean.filter((row) => row.isSoftware).length;
  const deptCounts = new Map<string, number>();
  for (const row of clean) {
    const dept = cleanLine(row.department);
    if (dept) {
      deptCounts.set(dept, (deptCounts.get(dept) ?? 0) + 1);
    }
  }
  const topDepts = [...deptCounts.entries()]
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([dept, count]) => `${dept} (${count})`);
  const seenTitles = new Set<string>();
  const otherTitles: string[] = [];
  for (const row of clean) {
    if (selfPostingId && row.postingId === selfPostingId) {
      continue;
    }
    const title = cleanLine(row.title);
    const key = title.toLowerCase();
    if (title && !seenTitles.has(key)) {
      seenTitles.add(key);
      otherTitles.push(title);
    }
  }
  const header = `${clean.length} ${clean.length === 1 ? 'active opening' : 'active openings'} (${sweCount} software)`;
  const parts = [
    topDepts.length > 0 ? `${header} across ${topDepts.join(', ')}` : header,
    ...(otherTitles.length > 0
      ? [
          `Other roles: ${otherTitles.slice(0, 5).join(', ')}${otherTitles.length > 5 ? ` (+${otherTitles.length - 5} more)` : ''}`,
        ]
      : []),
  ];
  const joined = parts.join('. ');
  const clipped =
    joined.length > FitChecks.fitCheckLimits.hiringContext
      ? `${joined.slice(0, FitChecks.fitCheckLimits.hiringContext - 1).trim()}…`
      : joined;
  return PromptGuard.scanListingForInjections({ posting: clipped }).allAlerts.length > 0
    ? ''
    : clipped;
}

/**
 * Summarizes the company's current indexed ATS openings cleanly (filtering out any
 * injection-bearing titles or departments) for deep fit and interview prep context.
 */
export function companyHiringContextOf(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  job: Pick<JobRow, 'postingKey' | 'url' | 'company'>,
  now: number,
) {
  return Effect.gen(function* () {
    const boardId = yield* resolveBoardId(db, organizationId, job, now);
    if (!boardId) {
      return '';
    }
    const rows = yield* Sql.rows(
      db,
      Rows.decodeBoardOpeningRow,
      `SELECT * FROM jobs_board_openings WHERE ${BoardOpenings.activeOpeningCondition} AND board_id = ?`,
      [organizationId, now, boardId],
    );
    return summarizeOpeningsContext(rows, postingIdFromKey(job.postingKey));
  });
}
