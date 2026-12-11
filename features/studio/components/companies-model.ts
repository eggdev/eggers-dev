import type {
  CompanyFilters,
  CompanyLens,
  CompanyPostedFilter,
  SortColumn,
  SortOrder,
} from '@features/studio/components/companies-filters';
import { searchWords } from '@features/studio/components/jobs-list';
import { stages, workplaces as allWorkplaces } from '@repo/jobs/contract/applications';
import type { Stage, Workplace } from '@repo/jobs/contract/applications';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import { boardSummaryKeyOf, summarizeOpenings } from '@repo/jobs/contract/board-summaries';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import { boardOf } from '@repo/jobs/contract/boards';
import type { CompanySizeBand } from '@repo/jobs/contract/company-metadata';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { isSoftwareRole } from '@repo/jobs/contract/software-roles';
import type { StudioCompany } from '@repo/jobs/ui/studio-companies';

export type CompanyTableRow = {
  readonly company: StudioCompany;
  readonly sizeBand: CompanySizeBand;
  readonly employees: number | null;
  readonly headquarters: string;
  readonly sector: string;
  readonly totalOpenings: number | null;
  readonly sweOpenings: number | null;
  readonly newestSweAt: string;
  readonly newestPostedAt: string;
  readonly workplaces: ReadonlyArray<Workplace>;
  readonly paySummary: string;
  readonly checkedAt: string;
  readonly trackedCount: number;
  readonly activeStage: Stage | '';
  readonly bestFit?: Fit;
  readonly isLiveBoard: boolean;
};

const dayMs = 86_400_000;

const stagePriority: Record<Stage, number> = {
  Interviewing: 5,
  Applied: 4,
  Saved: 3,
  Found: 2,
  Closed: 1,
};

function maxIso(values: ReadonlyArray<string>): string {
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

function highestStage(jobs: ReadonlyArray<Job>): Stage | '' {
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

function liveSummaryOf(
  company: StudioCompany,
  liveReads: ReadonlyMap<string, BoardOpenings>,
  now: number,
): BoardSummary | undefined {
  const { board } = company;
  if (!board) {
    return undefined;
  }
  const parsed = boardOf(board.url);
  const live = liveReads.get(board.url.toLowerCase());
  if (!parsed || !live) {
    return undefined;
  }
  return summarizeOpenings(
    boardSummaryKeyOf(parsed),
    board.url,
    live.openings,
    live.checkedAt,
    now,
  );
}

function resolveCounts(
  summary: BoardSummary | undefined,
  company: StudioCompany,
  trackedCount: number,
  trackedSweCount: number,
): { readonly totalOpenings: number | null; readonly sweOpenings: number | null } {
  if (summary) {
    return { totalOpenings: summary.totalOpenings, sweOpenings: summary.sweOpenings };
  }
  if (company.watch?.lastReadAt) {
    return {
      totalOpenings: company.watch.lastPostingCount,
      sweOpenings: trackedCount > 0 ? trackedSweCount : null,
    };
  }
  if (trackedCount > 0) {
    return { totalOpenings: trackedCount, sweOpenings: trackedSweCount };
  }
  return { totalOpenings: null, sweOpenings: null };
}

function resolveWorkplaces(
  summary: BoardSummary | undefined,
  tracked: ReadonlyArray<Job>,
): ReadonlyArray<Workplace> {
  if (summary && summary.workplaces.length > 0) {
    return summary.workplaces;
  }
  const set = new Set<Workplace>();
  for (const job of tracked) {
    const found = allWorkplaces.find((item) => item === job.workplace);
    if (found) {
      set.add(found);
    }
  }
  return allWorkplaces.filter((item) => set.has(item));
}

function trackedFallback(jobs: ReadonlyArray<Job>, now: number) {
  const active = jobs.filter(
    (job) => job.listed && (!job.closesAt || Date.parse(job.closesAt) > now),
  );
  const swe = active.filter((job) => isSoftwareRole(job.title, job.department ?? ''));
  return {
    count: active.length,
    sweCount: swe.length,
    newestPostedAt: maxIso(active.map((job) => job.postedAt ?? '')),
    newestSweAt: maxIso(swe.map((job) => job.postedAt ?? '')),
    pay: swe.find((job) => job.pay)?.pay ?? active.find((job) => job.pay)?.pay ?? '',
    active,
  };
}

function companyContext(company: StudioCompany) {
  const { metadata, board } = company;
  return {
    sizeBand: metadata?.sizeBand ?? 'unknown',
    employees: metadata?.employees ?? null,
    headquarters: metadata?.headquarters ?? '',
    sector: metadata?.sector ?? '',
    isLiveBoard: Boolean(board && boardOf(board.url)),
  };
}

/** Merges synced board summaries, Studio jobs/fits, metadata, and any live board reads. */
export function companyRowOf(
  company: StudioCompany,
  liveReads: ReadonlyMap<string, BoardOpenings>,
  now: number,
): CompanyTableRow {
  const sourceSummary = liveSummaryOf(company, liveReads, now) ?? company.summary;
  const fallback = trackedFallback(company.jobs, now);
  const { totalOpenings, sweOpenings } = resolveCounts(
    sourceSummary,
    company,
    fallback.count,
    fallback.sweCount,
  );
  const newestPostedAt = sourceSummary?.newestPostedAt || fallback.newestPostedAt;
  const newestSweAt = sourceSummary?.newestSweAt || fallback.newestSweAt || newestPostedAt;
  return {
    company,
    ...companyContext(company),
    totalOpenings,
    sweOpenings,
    newestSweAt,
    newestPostedAt,
    workplaces: resolveWorkplaces(sourceSummary, fallback.active),
    paySummary: sourceSummary?.paySummary || fallback.pay,
    checkedAt: sourceSummary?.checkedAt || company.watch?.lastReadAt || '',
    trackedCount: company.jobs.length,
    activeStage: highestStage(company.jobs),
    bestFit: company.bestFit,
  };
}

export function companyRowsOf(
  companies: ReadonlyArray<StudioCompany>,
  liveReads: ReadonlyMap<string, BoardOpenings>,
  now: number,
): Array<CompanyTableRow> {
  return companies.map((company) => companyRowOf(company, liveReads, now));
}

function matchesLens(row: CompanyTableRow, lens: CompanyLens, now: number): boolean {
  switch (lens) {
    case 'all': {
      return true;
    }
    case 'fresh': {
      const newestMs = Date.parse(row.newestSweAt || row.newestPostedAt);
      if (Number.isFinite(newestMs) && newestMs <= now && newestMs >= now - 14 * dayMs) {
        return true;
      }
      return (row.sweOpenings ?? 0) > 0;
    }
    case 'high-fit': {
      const score = row.bestFit?.state === 'rated' ? row.bestFit.score : 0;
      return score >= 7 || ['Saved', 'Applied', 'Interviewing'].includes(row.activeStage);
    }
    case 'watching': {
      return row.company.watched;
    }
    case 'live': {
      return row.isLiveBoard;
    }
  }
}

export function lensCountsOf(
  rows: ReadonlyArray<CompanyTableRow>,
  now: number,
): Record<CompanyLens, number> {
  return {
    all: rows.length,
    fresh: rows.filter((row) => matchesLens(row, 'fresh', now)).length,
    'high-fit': rows.filter((row) => matchesLens(row, 'high-fit', now)).length,
    watching: rows.filter((row) => matchesLens(row, 'watching', now)).length,
    live: rows.filter((row) => matchesLens(row, 'live', now)).length,
  };
}

const windowMsMap: Record<CompanyPostedFilter, number> = {
  any: Infinity,
  '24h': dayMs,
  '7d': 7 * dayMs,
  '30d': 30 * dayMs,
};

function matchesNonLensFilters(
  row: CompanyTableRow,
  filters: CompanyFilters,
  words: ReadonlyArray<string>,
  now: number,
): boolean {
  if (filters.size !== 'all' && row.sizeBand !== filters.size) {
    return false;
  }
  if (filters.workplace !== 'all' && !row.workplaces.includes(filters.workplace)) {
    return false;
  }
  if (filters.softwareOnly && (row.sweOpenings ?? 0) === 0) {
    return false;
  }
  if (filters.posted !== 'any') {
    const ms = Date.parse(row.newestSweAt || row.newestPostedAt);
    if (!Number.isFinite(ms) || ms > now || ms < now - windowMsMap[filters.posted]) {
      return false;
    }
  }
  if (words.length === 0) {
    return true;
  }
  const haystack = [
    row.company.name,
    row.company.domain,
    row.company.board?.provider ?? '',
    row.headquarters,
    row.sector,
    ...row.company.jobs.map((job) => job.title),
  ]
    .join(' ')
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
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
  const ms = Date.parse(row.newestSweAt || row.newestPostedAt);
  if (Number.isFinite(ms)) {
    return ms;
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
  const leftMs = Date.parse(a.newestSweAt || a.newestPostedAt);
  const rightMs = Date.parse(b.newestSweAt || b.newestPostedAt);
  return compareNullable(
    Number.isFinite(leftMs) ? leftMs : null,
    Number.isFinite(rightMs) ? rightMs : null,
    dir,
  );
}

function compareActivity(a: CompanyTableRow, b: CompanyTableRow, dir: SortOrder): number {
  const fitA = a.bestFit?.state === 'rated' ? a.bestFit.score : -1;
  const fitB = b.bestFit?.state === 'rated' ? b.bestFit.score : -1;
  const diff =
    activityKey(b) - activityKey(a) ||
    (b.sweOpenings ?? -1) - (a.sweOpenings ?? -1) ||
    fitB - fitA ||
    b.trackedCount - a.trackedCount ||
    Number(b.company.watched) - Number(a.company.watched);
  return dir === 'asc' ? -diff : diff;
}

function compareRows(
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
        compareNullable(a.sweOpenings ?? a.totalOpenings, b.sweOpenings ?? b.totalOpenings, dir) ||
        nameOrder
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

export function filterAndSortCompanyRows(
  rows: ReadonlyArray<CompanyTableRow>,
  filters: CompanyFilters,
  now: number,
): Array<CompanyTableRow> {
  const words = searchWords(filters.query);
  return rows
    .filter(
      (row) =>
        matchesLens(row, filters.lens, now) && matchesNonLensFilters(row, filters, words, now),
    )
    .toSorted((a, b) => compareRows(a, b, filters.sortBy, filters.sortDir));
}
