import type { SortColumn, SortOrder } from '@features/studio/model/companies-filters';
import type { CompanyTableRow } from '@features/studio/model/companies-model';
import * as Applications from '@repo/jobs/contract/applications';
import type { Stage } from '@repo/jobs/contract/applications';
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

const stagePriority: globalThis.Record<Stage, number> = {
  Offer: 6,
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
    if (stageRank > rank && Applications.stages.includes(job.stage)) {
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
  const comparators: Readonly<globalThis.Record<SortColumn, () => number>> = {
    company: () => (dir === 'asc' ? nameOrder : -nameOrder),
    size: () => compareNullable(a.employees, b.employees, dir) || nameOrder,
    roles: () =>
      compareNullable(
        a.matchingOpenings ?? a.sweOpenings ?? a.totalOpenings,
        b.matchingOpenings ?? b.sweOpenings ?? b.totalOpenings,
        dir,
      ) || nameOrder,
    newest: () => compareNewest(a, b, dir) || nameOrder,
    fit: () => compareFit(a, b, dir) || nameOrder,
    activity: () => compareActivity(a, b, dir) || nameOrder,
  };
  return comparators[col]();
}
