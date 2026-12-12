import type { SortColumn, SortOrder } from '@features/studio/components/companies-filters';
import type { CompanyTableRow } from '@features/studio/components/companies-model';
import { stages } from '@repo/jobs/contract/applications';
import type { Stage } from '@repo/jobs/contract/applications';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import type { Job } from '@repo/jobs/contract/jobs';

export function maxIso(values: ReadonlyArray<string>): string {
  let best = '';
  let bestMs = -Infinity;
  for (const value of values) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms;
      best = new Date(ms).toISOString();
    }
  }
  return best;
}

/** Whether a cached live board response has been superseded by a newer synced BoardSummary. */
export function isLiveCacheStale(
  live: BoardOpenings | null,
  summary: BoardSummary | undefined,
): boolean {
  if (!live || !summary) {
    return false;
  }
  const liveMs = Date.parse(live.checkedAt);
  const syncedMs = Date.parse(summary.checkedAt);
  return Number.isFinite(syncedMs) && (!Number.isFinite(liveMs) || syncedMs > liveMs);
}

/** Finds a typed select option value or returns the default fallback. */
export function optionValue<T extends string>(
  options: ReadonlyArray<{ readonly value: T }>,
  candidate: string,
  fallback: T,
): T {
  return options.find((item) => item.value === candidate)?.value ?? fallback;
}

/** Empty state message tailored to whether search text or structured filters hid results. */
export function emptyDirectoryCopy(
  query: string,
  hasStructuredFilters: boolean,
  hasFilters: boolean,
): string {
  if (query.trim() && !hasStructuredFilters) {
    return 'No matching companies. Try another name or website.';
  }
  return hasFilters
    ? 'No companies match these filters. Try adjusting your criteria.'
    : 'The company directory is empty.';
}

/** Keeps rows in their pinned expansion order while preserving any newly matching rows afterward. */
export function orderPinnedRows(
  rows: ReadonlyArray<CompanyTableRow>,
  pinnedOrder: ReadonlyArray<string>,
): Array<CompanyTableRow> {
  const orderIndex = new Map(pinnedOrder.map((companyId, idx) => [companyId, idx]));
  return rows.toSorted((a, b) => {
    const left = orderIndex.get(a.company.id);
    const right = orderIndex.get(b.company.id);
    if (left !== undefined && right !== undefined) {
      return left - right;
    }
    if (left !== undefined) {
      return -1;
    }
    if (right !== undefined) {
      return 1;
    }
    return 0;
  });
}

const stagePriority: Record<Stage, number> = {
  Interviewing: 5,
  Applied: 4,
  Saved: 3,
  Found: 2,
  Closed: 1,
};

export function highestStage(jobs: ReadonlyArray<Job>): Stage | '' {
  let best: Stage | '' = '';
  let rank = 0;
  for (const job of jobs) {
    const stageRank = stagePriority[job.stage];
    if (stageRank > rank && stages.includes(job.stage)) {
      rank = stageRank;
      best = job.stage;
    }
  }
  return best;
}

function compareNullable(
  a: number | null | undefined,
  b: number | null | undefined,
  dir: SortOrder,
) {
  const left = typeof a === 'number' && Number.isFinite(a) ? a : null;
  const right = typeof b === 'number' && Number.isFinite(b) ? b : null;
  if (left === null && right === null) {
    return 0;
  }
  if (left === null) {
    return 1;
  }
  if (right === null) {
    return -1;
  }
  return dir === 'asc' ? left - right : right - left;
}

function activityKey(row: CompanyTableRow): number {
  const ms = Date.parse(row.matchingNewestAt || row.newestSweAt || row.newestPostedAt);
  if (Number.isFinite(ms)) {
    return ms;
  }
  if ((row.matchingOpenings ?? 0) > 0) {
    return 3;
  }
  if ((row.sweOpenings ?? 0) > 0) {
    return 2;
  }
  return row.company.watched || row.trackedCount > 0 ? 1 : 0;
}

function compareFit(a: CompanyTableRow, b: CompanyTableRow, dir: SortOrder): number {
  const fitA = a.bestFit?.state === 'rated' ? a.bestFit.score : null;
  const fitB = b.bestFit?.state === 'rated' ? b.bestFit.score : null;
  return (
    compareNullable(fitA, fitB, dir) ||
    compareNullable(
      a.activeStage ? stagePriority[a.activeStage] : null,
      b.activeStage ? stagePriority[b.activeStage] : null,
      dir,
    )
  );
}

function compareNewest(a: CompanyTableRow, b: CompanyTableRow, dir: SortOrder): number {
  const leftMs = Date.parse(a.matchingNewestAt || a.newestSweAt);
  const rightMs = Date.parse(b.matchingNewestAt || b.newestSweAt);
  return compareNullable(
    Number.isFinite(leftMs) ? leftMs : null,
    Number.isFinite(rightMs) ? rightMs : null,
    dir,
  );
}

function compareActivity(a: CompanyTableRow, b: CompanyTableRow, dir: SortOrder): number {
  const fitA = a.bestFit?.state === 'rated' ? a.bestFit.score : -1;
  const fitB = b.bestFit?.state === 'rated' ? b.bestFit.score : -1;
  const matchDiff = (b.matchingOpenings ?? -1) - (a.matchingOpenings ?? -1);
  const hasMatchDiff =
    Number((b.matchingOpenings ?? 0) > 0) - Number((a.matchingOpenings ?? 0) > 0);
  const diff =
    hasMatchDiff ||
    activityKey(b) - activityKey(a) ||
    matchDiff ||
    (b.sweOpenings ?? -1) - (a.sweOpenings ?? -1) ||
    fitB - fitA ||
    b.trackedCount - a.trackedCount ||
    Number(b.company.watched) - Number(a.company.watched);
  return dir === 'asc' ? -diff : diff;
}

/** Compares two Companies table rows for the active column and direction with deterministic name tie-break. */
export function compareCompanyRows(
  a: CompanyTableRow,
  b: CompanyTableRow,
  col: SortColumn,
  dir: SortOrder,
): number {
  const nameOrder =
    a.company.name.localeCompare(b.company.name, 'en') || a.company.id.localeCompare(b.company.id);
  switch (col) {
    case 'company': {
      return dir === 'asc' ? nameOrder : -nameOrder;
    }
    case 'size': {
      return compareNullable(a.employees, b.employees, dir) || nameOrder;
    }
    case 'roles': {
      return (
        compareNullable(
          a.matchingOpenings ?? a.sweOpenings ?? a.totalOpenings,
          b.matchingOpenings ?? b.sweOpenings ?? b.totalOpenings,
          dir,
        ) || nameOrder
      );
    }
    case 'newest': {
      return compareNewest(a, b, dir) || nameOrder;
    }
    case 'fit': {
      return compareFit(a, b, dir) || nameOrder;
    }
    case 'activity': {
      return compareActivity(a, b, dir) || nameOrder;
    }
  }
}
