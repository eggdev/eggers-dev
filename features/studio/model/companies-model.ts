import type {
  CompanyFilters,
  CompanyLens,
  CompanyPostedFilter,
} from '@features/studio/model/companies-filters';
import * as CompaniesSort from '@features/studio/model/companies-sort';
import * as JobsList from '@features/studio/model/jobs-list';
import * as Applications from '@repo/jobs/contract/applications';
import type { Stage, Workplace } from '@repo/jobs/contract/applications';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import type {
  BoardCompanySearchResult,
  CompanyMatchSample,
  CompanyOpeningMatch,
} from '@repo/jobs/contract/board-search';
import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import type { CompanySizeBand } from '@repo/jobs/contract/company-metadata';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { isSoftwareRole } from '@repo/jobs/contract/software-roles';
import type { StudioCompany } from '@repo/jobs/contract/studio-companies';

export type CompanyTableRow = {
  readonly company: StudioCompany;
  readonly boardId: string;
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
  readonly matchingOpenings?: number;
  readonly matchingSweOpenings?: number;
  readonly matchingNewestAt?: string;
  readonly sampleOpenings?: ReadonlyArray<CompanyMatchSample>;
};

const dayMs = 86_400_000;

function liveSummaryOf(
  company: StudioCompany,
  liveReads: ReadonlyMap<string, BoardOpenings>,
  now: number,
): BoardSummary | undefined {
  const { board } = company;
  if (!board) {
    return undefined;
  }
  const parsed = Boards.boardOf(board.url);
  const live = liveReads.get(board.url.toLowerCase());
  if (!parsed || !live) {
    return undefined;
  }
  return BoardSummaries.summarizeOpenings(
    BoardSummaries.boardSummaryKeyOf(parsed),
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
    const found = Applications.workplaces.find((item) => item === job.workplace);
    if (found) {
      set.add(found);
    }
  }
  return Applications.workplaces.filter((item) => set.has(item));
}

function trackedFallback(jobs: ReadonlyArray<Job>, now: number) {
  const active = jobs.filter(
    (job) => job.listed && (!job.closesAt || Date.parse(job.closesAt) > now),
  );
  const swe = active.filter((job) => isSoftwareRole(job.title, job.department ?? ''));
  return {
    count: active.length,
    sweCount: swe.length,
    newestPostedAt: CompaniesSort.maxIso(active.map((job) => job.postedAt ?? '')),
    newestSweAt: CompaniesSort.maxIso(swe.map((job) => job.postedAt ?? '')),
    pay: swe.find((job) => job.pay)?.pay ?? active.find((job) => job.pay)?.pay ?? '',
    active,
  };
}

function companyContext(company: StudioCompany) {
  const { metadata, board } = company;
  const parsed = board ? Boards.boardOf(board.url) : undefined;
  return {
    boardId: parsed ? BoardSummaries.boardSummaryKeyOf(parsed) : '',
    sizeBand: metadata?.sizeBand ?? 'unknown',
    employees: metadata?.employees ?? null,
    headquarters: metadata?.headquarters ?? '',
    sector: metadata?.sector ?? '',
    isLiveBoard: Boolean(parsed),
  };
}

function newerSummary(
  live: BoardSummary | undefined,
  synced: BoardSummary | undefined,
): BoardSummary | undefined {
  if (!live) {
    return synced;
  }
  if (!synced) {
    return live;
  }
  const liveMs = Date.parse(live.checkedAt);
  const syncedMs = Date.parse(synced.checkedAt);
  if (Number.isFinite(syncedMs) && (!Number.isFinite(liveMs) || syncedMs > liveMs)) {
    return synced;
  }
  return live;
}

/** Merges synced board summaries, Studio jobs/fits, metadata, and any live board reads. */
export function companyRowOf(
  company: StudioCompany,
  liveReads: ReadonlyMap<string, BoardOpenings>,
  now: number,
): CompanyTableRow {
  const sourceSummary = newerSummary(liveSummaryOf(company, liveReads, now), company.summary);
  const fallback = trackedFallback(company.jobs, now);
  const { totalOpenings, sweOpenings } = resolveCounts(
    sourceSummary,
    company,
    fallback.count,
    fallback.sweCount,
  );
  const newestPostedAt = sourceSummary ? sourceSummary.newestPostedAt : fallback.newestPostedAt;
  const newestSweAt = sourceSummary ? sourceSummary.newestSweAt : fallback.newestSweAt;
  const workplaces = sourceSummary
    ? sourceSummary.workplaces
    : resolveWorkplaces(undefined, fallback.active);
  return {
    company,
    ...companyContext(company),
    totalOpenings,
    sweOpenings,
    newestSweAt,
    newestPostedAt,
    workplaces,
    paySummary: sourceSummary ? sourceSummary.paySummary : fallback.pay,
    checkedAt: sourceSummary?.checkedAt || company.watch?.lastReadAt || '',
    trackedCount: company.jobs.length,
    activeStage: CompaniesSort.highestStage(company.jobs),
    ...(company.bestFit ? { bestFit: company.bestFit } : {}),
  };
}

function withinWindow(iso: string, windowMs: number, now: number): boolean {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms <= now && ms >= now - windowMs;
}

const lensPredicates: Readonly<
  globalThis.Record<CompanyLens, (row: CompanyTableRow, now: number) => boolean>
> = {
  all: () => true,
  fresh: (row, now) => (row.sweOpenings ?? 0) > 0 && withinWindow(row.newestSweAt, 14 * dayMs, now),
  'high-fit': (row) => row.bestFit?.state === 'rated' && row.bestFit.score >= 7,
  watching: (row) => row.company.watched,
  live: (row) => row.isLiveBoard,
};

function matchesLens(row: CompanyTableRow, lens: CompanyLens, now: number): boolean {
  return lensPredicates[lens](row, now);
}

export function lensCountsOf(
  rows: ReadonlyArray<CompanyTableRow>,
  now: number,
): globalThis.Record<CompanyLens, number> {
  return {
    all: rows.length,
    fresh: rows.filter((row) => matchesLens(row, 'fresh', now)).length,
    'high-fit': rows.filter((row) => matchesLens(row, 'high-fit', now)).length,
    watching: rows.filter((row) => matchesLens(row, 'watching', now)).length,
    live: rows.filter((row) => matchesLens(row, 'live', now)).length,
  };
}

const windowMsMap: globalThis.Record<CompanyPostedFilter, number> = {
  any: Infinity,
  '24h': dayMs,
  '7d': 7 * dayMs,
  '30d': 30 * dayMs,
};

/** Whether a company's own name/domain/metadata/tracked jobs match every search word. */
function matchesCompanyMetadataText(row: CompanyTableRow, words: ReadonlyArray<string>): boolean {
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

function matchesSummaryConstraints(
  row: CompanyTableRow,
  filters: CompanyFilters,
  words: ReadonlyArray<string>,
  now: number,
): boolean {
  if (filters.workplace !== 'all' && !row.workplaces.includes(filters.workplace)) {
    return false;
  }
  if (filters.softwareOnly && (row.sweOpenings ?? 0) === 0) {
    return false;
  }
  if (filters.hasPay && !row.paySummary.trim()) {
    return false;
  }
  if (filters.posted !== 'any') {
    const timestamp = filters.softwareOnly
      ? row.newestSweAt
      : row.newestPostedAt || row.newestSweAt;
    if (!withinWindow(timestamp, windowMsMap[filters.posted], now)) {
      return false;
    }
  }
  return matchesCompanyMetadataText(row, words);
}

function withServerMatch(
  row: CompanyTableRow,
  match: CompanyOpeningMatch | undefined,
): CompanyTableRow {
  if (!match) {
    return row;
  }
  return {
    ...row,
    matchingOpenings: match.matchingCount,
    matchingSweOpenings: match.matchingSweCount,
    matchingNewestAt: match.newestMatchAt,
    workplaces: match.workplaces.length > 0 ? match.workplaces : row.workplaces,
    paySummary: match.paySummary || row.paySummary,
    sampleOpenings: match.sampleOpenings,
  };
}

function resolveFilteredRow(
  row: CompanyTableRow,
  filters: CompanyFilters,
  words: ReadonlyArray<string>,
  now: number,
  options: {
    readonly hasOpeningConstraints: boolean;
    readonly hasOpeningQuery: boolean;
    readonly indexedSet: ReadonlySet<string>;
    readonly matchByBoardId: ReadonlyMap<string, CompanyOpeningMatch>;
    readonly hasServerSearch: boolean;
  },
): CompanyTableRow | null {
  if (filters.lens !== 'fresh' && !matchesLens(row, filters.lens, now)) {
    return null;
  }
  if (filters.size !== 'all' && row.sizeBand !== filters.size) {
    return null;
  }
  const match = row.boardId ? options.matchByBoardId.get(row.boardId) : undefined;
  if (
    options.hasServerSearch &&
    options.hasOpeningQuery &&
    row.boardId &&
    options.indexedSet.has(row.boardId)
  ) {
    if (!match && (options.hasOpeningConstraints || !matchesCompanyMetadataText(row, words))) {
      return null;
    }
    return withServerMatch(row, match);
  }
  if (filters.lens === 'fresh' && !matchesLens(row, 'fresh', now)) {
    return null;
  }
  if (!matchesSummaryConstraints(row, filters, words, now)) {
    return null;
  }
  return withServerMatch(row, options.hasOpeningQuery ? match : undefined);
}

export function filterAndSortCompanyRows(
  rows: ReadonlyArray<CompanyTableRow>,
  filters: CompanyFilters,
  now: number,
  companySearch?: BoardCompanySearchResult | null,
): CompanyTableRow[] {
  const words = JobsList.searchWords(filters.query);
  const hasOpeningConstraints =
    filters.lens === 'fresh' ||
    filters.workplace !== 'all' ||
    filters.posted !== 'any' ||
    filters.softwareOnly ||
    filters.hasPay;
  const options = {
    hasOpeningConstraints,
    hasOpeningQuery: hasOpeningConstraints || words.length > 0,
    indexedSet: new Set(companySearch?.indexedBoardIds),
    matchByBoardId: new Map((companySearch?.matches ?? []).map((item) => [item.boardId, item])),
    hasServerSearch: Boolean(companySearch),
  };

  const filtered: CompanyTableRow[] = [];
  for (const row of rows) {
    const resolved = resolveFilteredRow(row, filters, words, now, options);
    if (resolved) {
      filtered.push(resolved);
    }
  }
  return filtered.toSorted((a, b) =>
    CompaniesSort.compareCompanyRows(a, b, filters.sortBy, filters.sortDir),
  );
}
