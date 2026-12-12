import { createBoardSearchStore } from '@features/studio/components/board-search-store';
import type {
  BoardSearchSnapshot,
  BoardSearchStore,
} from '@features/studio/components/board-search-store';
import {
  emptyCompanyFilters,
  nextOpeningSortState,
  parseOpeningSortOption,
} from '@features/studio/components/companies-filters';
import type {
  CompanyFilters,
  DiscoveryView,
  SortOrder,
} from '@features/studio/components/companies-filters';
import type { BoardOpeningsSearcher } from '@features/studio/components/use-board-loader';
import type { BoardIndex } from '@repo/jobs/contract/board-index';
import { searchParamsOf } from '@repo/jobs/contract/board-search';
import type {
  BoardCompanySearchResult,
  BoardOpeningSearchResult,
  BoardSearchQuery,
  OpeningSortColumn,
} from '@repo/jobs/contract/board-search';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import { useCallback, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';

export type BoardCompaniesSearcher = (
  query: BoardSearchQuery,
  signal: AbortSignal,
) => Promise<BoardCompanySearchResult>;

const searchPauseMs = 200;

function useSearchStore<T>(
  store: BoardSearchStore<T>,
  key: string,
  enabled: boolean,
  run: ((signal: AbortSignal) => Promise<T>) | undefined,
  version: string,
) {
  const subscribe = useCallback(
    (listener: () => void) => store.subscribe(key, enabled, run, listener, version),
    [store, key, enabled, run, version],
  );
  return useSyncExternalStore(subscribe, store.getSnapshot, store.getSnapshot);
}

function freshTotals(
  snapshot:
    | BoardSearchSnapshot<BoardOpeningSearchResult>
    | BoardSearchSnapshot<BoardCompanySearchResult>,
  indexVersion: string,
) {
  if (!snapshot.data || snapshot.dataVersion !== indexVersion) {
    return null;
  }
  return {
    boards: snapshot.data.indexedBoards,
    openings: snapshot.data.indexedOpenings,
    swe: snapshot.data.indexedSweOpenings,
  };
}

function totalsFromResult(
  view: DiscoveryView,
  openingsSearch: BoardSearchSnapshot<BoardOpeningSearchResult>,
  companiesSearch: BoardSearchSnapshot<BoardCompanySearchResult>,
  indexVersion: string,
) {
  const primary = view === 'jobs' ? openingsSearch : companiesSearch;
  const fallback = view === 'jobs' ? companiesSearch : openingsSearch;
  return freshTotals(primary, indexVersion) ?? freshTotals(fallback, indexVersion);
}

function effectiveCompanyFilters(filters: CompanyFilters) {
  const freshLens = filters.lens === 'fresh';
  const posted =
    freshLens && (filters.posted === 'any' || filters.posted === '30d') ? '14d' : filters.posted;
  return {
    posted,
    softwareOnly: filters.softwareOnly || freshLens,
  };
}

function hasOpeningFilter(filters: CompanyFilters, debouncedQuery: string): boolean {
  return (
    filters.lens === 'fresh' ||
    debouncedQuery.trim() !== '' ||
    filters.workplace !== 'all' ||
    filters.posted !== 'any' ||
    filters.softwareOnly ||
    filters.hasPay
  );
}

function hashText(text: string): number {
  let hash = 2_166_136_261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.codePointAt(i) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

function summariesVersionOf(summaries: ReadonlyArray<BoardSummary>): string {
  let maxCheckedAt = '';
  let xor = 0;
  let sum = 0;
  for (const item of summaries) {
    if (item.checkedAt > maxCheckedAt) {
      maxCheckedAt = item.checkedAt;
    }
    const sig = hashText(
      `${item.id}\t${item.checkedAt}\t${item.totalOpenings}\t${item.sweOpenings}\t${item.newestPostedAt}`,
    );
    xor ^= sig;
    sum = (sum + sig) >>> 0;
  }
  return `${summaries.length}:${maxCheckedAt}:${xor.toString(36)}:${sum.toString(36)}`;
}

function formatIndexVersion(
  boardIndex: BoardIndex | undefined,
  summariesVersion: string,
  liveReadSeq: number,
): string {
  return `${boardIndex?.indexedBoards ?? 0}|${boardIndex?.totalOpenings ?? 0}|${boardIndex?.sweOpenings ?? 0}|${boardIndex?.lastRunAt ?? ''}|${summariesVersion}|${liveReadSeq}`;
}

function stableCompanySearch(
  companiesSearch: BoardSearchSnapshot<BoardCompanySearchResult>,
  companiesQueryKey: string,
  debouncedQuery: string,
  liveQuery: string,
) {
  if (
    companiesSearch.data &&
    companiesSearch.dataKey === companiesQueryKey &&
    debouncedQuery === liveQuery
  ) {
    return companiesSearch.data;
  }
  return null;
}

function isSearchingCompanies(
  boardIndex: BoardIndex | undefined,
  searchBoardsCount: number,
  hasOpeningQuery: boolean,
  status: BoardSearchSnapshot<BoardCompanySearchResult>['status'],
  debouncedQuery: string,
  liveQuery: string,
): boolean {
  const indexed = Math.max(boardIndex?.indexedBoards ?? 0, searchBoardsCount);
  return indexed > 0 && hasOpeningQuery && (status === 'loading' || debouncedQuery !== liveQuery);
}

/**
 * Owns shared discovery filters, debounced search queries, and external search stores for both
 * the Companies view and the Available jobs view.
 */
export function useBoardDiscovery({
  initialView,
  pageSize,
  boardIndex,
  boardSummaries = [],
  liveReadSeq,
  searchBoardOpenings,
  searchBoardCompanies,
}: {
  readonly initialView: DiscoveryView;
  readonly pageSize: number;
  readonly boardIndex?: BoardIndex;
  readonly boardSummaries?: ReadonlyArray<BoardSummary>;
  readonly liveReadSeq: number;
  readonly searchBoardOpenings?: BoardOpeningsSearcher;
  readonly searchBoardCompanies?: BoardCompaniesSearcher;
}) {
  const [view, setView] = useState<DiscoveryView>(initialView);
  const [filters, setFilters] = useState<CompanyFilters>(emptyCompanyFilters);
  const [debouncedQuery, setDebouncedQuery] = useState(emptyCompanyFilters.query);
  const [jobsSortBy, setJobsSortBy] = useState<OpeningSortColumn>('newest');
  const [jobsSortDir, setJobsSortDir] = useState<SortOrder>('desc');
  const [jobsPage, setJobsPage] = useState(0);
  const queryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [openingsStore] = useReducer(
    (state: BoardSearchStore<BoardOpeningSearchResult>) => state,
    undefined,
    () => createBoardSearchStore<BoardOpeningSearchResult>(),
  );
  const [companiesStore] = useReducer(
    (state: BoardSearchStore<BoardCompanySearchResult>) => state,
    undefined,
    () => createBoardSearchStore<BoardCompanySearchResult>(),
  );

  const clearQueryTimer = useCallback(() => {
    if (queryTimer.current !== null) {
      clearTimeout(queryTimer.current);
      queryTimer.current = null;
    }
  }, []);

  const abortSearches = useCallback(() => {
    clearQueryTimer();
    openingsStore.abort();
    companiesStore.abort();
  }, [clearQueryTimer, openingsStore, companiesStore]);

  const companyScope = effectiveCompanyFilters(filters);
  const hasOpeningQuery = hasOpeningFilter(filters, debouncedQuery);

  const companiesQuery = useMemo<BoardSearchQuery>(
    () => ({
      mode: 'companies',
      q: debouncedQuery,
      softwareOnly: companyScope.softwareOnly,
      workplace: filters.workplace,
      posted: companyScope.posted,
      size: filters.size,
      hasPay: filters.hasPay,
    }),
    [
      debouncedQuery,
      companyScope.softwareOnly,
      filters.workplace,
      companyScope.posted,
      filters.size,
      filters.hasPay,
    ],
  );

  const openingsQuery = useMemo<BoardSearchQuery>(
    () => ({
      mode: 'openings',
      q: debouncedQuery,
      softwareOnly: filters.softwareOnly,
      workplace: filters.workplace,
      posted: filters.posted,
      size: filters.size,
      hasPay: filters.hasPay,
      sort: jobsSortBy,
      dir: jobsSortDir,
      page: jobsPage,
      pageSize,
    }),
    [
      debouncedQuery,
      filters.softwareOnly,
      filters.workplace,
      filters.posted,
      filters.size,
      filters.hasPay,
      jobsSortBy,
      jobsSortDir,
      jobsPage,
      pageSize,
    ],
  );

  const companiesQueryKey = searchParamsOf(companiesQuery).toString();
  const openingsQueryKey = searchParamsOf(openingsQuery).toString();
  const companiesEnabled = view === 'companies' && Boolean(searchBoardCompanies) && hasOpeningQuery;
  const openingsEnabled = view === 'jobs' && Boolean(searchBoardOpenings);
  const summariesVersion = useMemo(() => summariesVersionOf(boardSummaries), [boardSummaries]);
  const indexVersion = formatIndexVersion(boardIndex, summariesVersion, liveReadSeq);

  const runCompaniesSearch = useMemo(
    () =>
      searchBoardCompanies
        ? (signal: AbortSignal) => searchBoardCompanies(companiesQuery, signal)
        : undefined,
    [searchBoardCompanies, companiesQuery],
  );
  const runOpeningsSearch = useMemo(
    () =>
      searchBoardOpenings
        ? (signal: AbortSignal) => searchBoardOpenings(openingsQuery, signal)
        : undefined,
    [searchBoardOpenings, openingsQuery],
  );

  const companiesSearch = useSearchStore(
    companiesStore,
    companiesQueryKey,
    companiesEnabled,
    runCompaniesSearch,
    indexVersion,
  );
  const openingsSearch = useSearchStore(
    openingsStore,
    openingsQueryKey,
    openingsEnabled,
    runOpeningsSearch,
    indexVersion,
  );

  const searchTotals = totalsFromResult(view, openingsSearch, companiesSearch, indexVersion);
  const activeCompanySearch = stableCompanySearch(
    companiesSearch,
    companiesQueryKey,
    debouncedQuery,
    filters.query,
  );
  const searchingIndexedCompanies = isSearchingCompanies(
    boardIndex,
    searchTotals?.boards ?? 0,
    hasOpeningQuery,
    companiesSearch.status,
    debouncedQuery,
    filters.query,
  );

  function setNextFilters(next: CompanyFilters, immediate = false) {
    setJobsPage(0);
    setFilters(next);
    if (next.query !== filters.query) {
      clearQueryTimer();
      if (immediate || next.query.trim() === '') {
        setDebouncedQuery(next.query);
      } else {
        queryTimer.current = setTimeout(() => {
          queryTimer.current = null;
          setDebouncedQuery(next.query);
        }, searchPauseMs);
      }
    }
  }

  return {
    view,
    setView: (next: DiscoveryView) => {
      clearQueryTimer();
      setDebouncedQuery(filters.query);
      setJobsPage(0);
      setView(next);
    },
    filters,
    setNextFilters,
    handleCommitQuery: () => {
      clearQueryTimer();
      setDebouncedQuery(filters.query);
    },
    jobsSortBy,
    jobsSortDir,
    handleJobsPageChange: setJobsPage,
    handleJobsSort: (column: OpeningSortColumn) => {
      const next = nextOpeningSortState(jobsSortBy, jobsSortDir, column);
      setJobsPage(0);
      setJobsSortBy(next.sortBy);
      setJobsSortDir(next.sortDir);
    },
    handleJobsSortOption: (value: string) => {
      const parsed = parseOpeningSortOption(value);
      setJobsPage(0);
      setJobsSortBy(parsed.sortBy);
      setJobsSortDir(parsed.sortDir);
    },
    openingsQueryKey,
    openingsSearch,
    handleRetryOpenings: () => openingsStore.refresh(),
    activeCompanySearch,
    searchingIndexedCompanies,
    searchTotals,
    abortSearches,
  };
}
