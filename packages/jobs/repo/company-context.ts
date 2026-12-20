import { boardSummaryKeyOf } from '@repo/jobs/contract/board-summaries';
import { boardOf } from '@repo/jobs/contract/boards';
import { fitCheckLimits } from '@repo/jobs/contract/fit-checks';
import { scanListingForInjections } from '@repo/jobs/contract/prompt-guard';
import { activeOpeningCondition } from '@repo/jobs/repo/board-openings';
import { jobsBoardOpenings } from '@repo/jobs/repo/board-openings-schema';
import type { BoardOpeningRow } from '@repo/jobs/repo/board-openings-schema';
import type { JobRow } from '@repo/jobs/repo/schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { and, eq, sql } from 'drizzle-orm';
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
  db: DrizzleDatabase,
  organizationId: string,
  job: Pick<JobRow, 'postingKey' | 'url' | 'company'>,
  now: number,
) {
  const byUrl = job.url ? boardOf(job.url) : undefined;
  if (byUrl) {
    return Effect.succeed(boardSummaryKeyOf(byUrl));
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
    .selectDistinct({ boardId: jobsBoardOpenings.boardId })
    .from(jobsBoardOpenings)
    .where(
      and(
        activeOpeningCondition(organizationId, now),
        sql`lower(trim(${jobsBoardOpenings.companyName})) = ${name}`,
      ),
    )
    .limit(2)
    .pipe(Effect.map((rows) => (rows.length === 1 ? (rows[0]?.boardId ?? '') : '')));
}

const cleanLine = (value: string) => value.replaceAll(/\s+/gu, ' ').trim();

function isCleanOpening(row: BoardOpeningRow): boolean {
  const raw = scanListingForInjections({
    company: row.companyName,
    title: row.title,
    department: row.department,
    posting: '',
  });
  if (raw.allAlerts.length > 0) {
    return false;
  }
  const normalized = scanListingForInjections({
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
  const otherTitles: Array<string> = [];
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
    joined.length > fitCheckLimits.hiringContext
      ? `${joined.slice(0, fitCheckLimits.hiringContext - 1).trim()}…`
      : joined;
  return scanListingForInjections({ posting: clipped }).allAlerts.length > 0 ? '' : clipped;
}

/**
 * Summarizes the company's current indexed ATS openings cleanly (filtering out any
 * injection-bearing titles or departments) for deep fit and interview prep context.
 */
export function companyHiringContextOf(
  db: DrizzleDatabase,
  organizationId: string,
  job: Pick<JobRow, 'postingKey' | 'url' | 'company'>,
  now: number,
) {
  return Effect.gen(function* () {
    const boardId = yield* resolveBoardId(db, organizationId, job, now);
    if (!boardId) {
      return '';
    }
    const rows = yield* db
      .select()
      .from(jobsBoardOpenings)
      .where(
        and(activeOpeningCondition(organizationId, now), eq(jobsBoardOpenings.boardId, boardId)),
      );
    return summarizeOpeningsContext(rows, postingIdFromKey(job.postingKey));
  });
}
