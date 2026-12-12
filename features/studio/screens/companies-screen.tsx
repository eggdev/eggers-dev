import { AgentFooter } from '@features/studio/components/agent-footer';
import { AvailableJobsTable } from '@features/studio/components/available-jobs-table';
import {
  emptyCompanyFilters,
  nextSortState,
  parseSortOption,
} from '@features/studio/components/companies-filters';
import type {
  CompanyFilters,
  DiscoveryView,
  SortColumn,
} from '@features/studio/components/companies-filters';
import { CompaniesIndexBar } from '@features/studio/components/companies-index-bar';
import {
  companyRowsOf,
  filterAndSortCompanyRows,
  lensCountsOf,
} from '@features/studio/components/companies-model';
import type { CompanyTableRow } from '@features/studio/components/companies-model';
import { orderPinnedRows } from '@features/studio/components/companies-sort';
import { CompaniesToolbar } from '@features/studio/components/companies-toolbar';
import { CompanyDirectoryPanel } from '@features/studio/components/company-directory-panel';
import { useOnePress } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useBoardDiscovery } from '@features/studio/components/use-board-discovery';
import type { BoardCompaniesSearcher } from '@features/studio/components/use-board-discovery';
import { useBoardLoader } from '@features/studio/components/use-board-loader';
import type {
  BoardOpeningsSearcher,
  BoardReader,
} from '@features/studio/components/use-board-loader';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { boardIndexId, boardIndexRecord, indexDirectory } from '@repo/jobs/contract/board-index';
import type { BoardIndex } from '@repo/jobs/contract/board-index';
import type { BoardOpeningSearchResult } from '@repo/jobs/contract/board-search';
import { boardSummaryRecord } from '@repo/jobs/contract/board-summaries';
import { fitRecord, jobRecord } from '@repo/jobs/contract/jobs';
import { useStudioCompanies } from '@repo/jobs/ui/studio-companies';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { usePendingCommand, useRecords } from '@repo/sync/ui/sync-provider';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

const pageSize = 25;

function companiesCountText(total: number, start: number, visibleLength: number): string {
  const unit = total === 1 ? '1 company' : `${total.toLocaleString('en-US')} companies`;
  return total > pageSize ? `${start + 1}–${start + visibleLength} of ${unit}` : unit;
}

function jobsCountText(data: BoardOpeningSearchResult | null): string {
  if (!data) {
    return 'Available jobs';
  }
  if (data.total === 0) {
    return '0 available jobs';
  }
  const start = data.page * data.pageSize;
  const end = start + data.openings.length;
  const unit =
    data.total === 1 ? '1 available job' : `${data.total.toLocaleString('en-US')} available jobs`;
  const scope =
    data.totalBoards > 0
      ? ` across ${data.totalBoards.toLocaleString('en-US')} ${data.totalBoards === 1 ? 'company' : 'companies'}`
      : '';
  return data.total > data.pageSize ? `${start + 1}–${end} of ${unit}${scope}` : `${unit}${scope}`;
}

function hasStructuredCompanyFilters(filters: CompanyFilters): boolean {
  return (
    filters.lens !== 'all' ||
    filters.size !== 'all' ||
    filters.posted !== 'any' ||
    filters.workplace !== 'all' ||
    filters.softwareOnly ||
    filters.hasPay
  );
}

function resolvedIndexCounts(
  boardIndex: BoardIndex | undefined,
  searchTotals: { readonly boards: number; readonly openings: number; readonly swe: number } | null,
) {
  if (searchTotals) {
    return {
      indexedBoards: searchTotals.boards,
      totalOpenings: searchTotals.openings,
      sweOpenings: searchTotals.swe,
    };
  }
  return {
    indexedBoards: boardIndex?.indexedBoards ?? 0,
    totalOpenings: boardIndex?.totalOpenings ?? 0,
    sweOpenings: boardIndex?.sweOpenings ?? 0,
  };
}

function resolvedJobsNavCount(
  view: DiscoveryView,
  openingsTotal: number | undefined,
  companyMatchTotal: number | undefined,
  fallbackTotal: number,
): number {
  if (view === 'jobs') {
    return openingsTotal ?? fallbackTotal;
  }
  return companyMatchTotal ?? fallbackTotal;
}

/**
 * Discovery hub joining the curated ATS company directory, live batch indexing, server-backed
 * per-opening company matching, and the filterable Available jobs table across all indexed roles.
 */
export function CompaniesScreen({
  readBoardOpenings,
  searchBoardOpenings,
  searchBoardCompanies,
  initialView = 'companies',
}: {
  readonly readBoardOpenings?: BoardReader;
  readonly searchBoardOpenings?: BoardOpeningsSearcher;
  readonly searchBoardCompanies?: BoardCompaniesSearcher;
  readonly initialView?: DiscoveryView;
}) {
  const { PlaceScreen, OnLeave } = useStudioRouter();
  const now = useDisplayClock();
  const companyDirectory = useStudioCompanies();
  const allJobs = useRecords(jobRecord);
  const allFits = useRecords(fitRecord);
  const boardIndex = useRecords(boardIndexRecord).find((row) => row.id === boardIndexId);
  const boardSummaries = useRecords(boardSummaryRecord);
  const {
    run: runDirectoryIndex,
    pending: startingIndex,
    refused: indexRefused,
  } = usePendingCommand(indexDirectory);
  const once = useOnePress();

  const [page, setPage] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pinnedOrder, setPinnedOrder] = useState<ReadonlyArray<string> | null>(null);

  const loader = useBoardLoader({ readBoardOpenings, searchBoardOpenings });
  const discovery = useBoardDiscovery({
    initialView,
    pageSize,
    boardIndex,
    boardSummaries,
    liveReadSeq: loader.liveReadSeq,
    searchBoardOpenings,
    searchBoardCompanies,
  });

  const { cancelPendingBoards } = loader;
  const { abortSearches } = discovery;
  const handleCleanup = useCallback(() => {
    cancelPendingBoards();
    abortSearches();
  }, [cancelPendingBoards, abortSearches]);

  const attachRoot = useCallback(
    (node: View | null) => {
      if (node === null) {
        handleCleanup();
      }
    },
    [handleCleanup],
  );

  const rows = companyRowsOf(companyDirectory, loader.liveReadsMap, now);
  const companiesByBoardId = useMemo(
    () => new Map(rows.filter((row) => row.boardId).map((row) => [row.boardId, row])),
    [rows],
  );
  const totalDirectoryBoards = rows.filter((row) => row.isLiveBoard).length;
  const lensCounts = lensCountsOf(rows, now);
  const counts = resolvedIndexCounts(boardIndex, discovery.searchTotals);
  const indexingActive = startingIndex || Boolean(boardIndex?.running);

  const orderedMatches = filterAndSortCompanyRows(
    rows,
    discovery.filters,
    now,
    discovery.activeCompanySearch,
  );
  const matches =
    expandedId !== null && pinnedOrder !== null
      ? orderPinnedRows(orderedMatches, pinnedOrder)
      : orderedMatches;
  const total = matches.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const boundedPage = Math.max(0, Math.min(page, pageCount - 1));
  const start = boundedPage * pageSize;
  const visible = matches.slice(start, start + pageSize);

  const { filters } = discovery;
  const hasStructuredFilters = hasStructuredCompanyFilters(filters);
  const hasFilters = filters.query.trim() !== '' || hasStructuredFilters;

  function updateFilters(next: CompanyFilters, immediate = false) {
    loader.cancelPendingBoards();
    setPinnedOrder(null);
    setExpandedId(null);
    setPage(0);
    discovery.setNextFilters(next, immediate);
  }

  function handleToggleExpand(row: CompanyTableRow) {
    loader.cancelPendingBoards();
    if (expandedId === row.company.id) {
      setExpandedId(null);
      setPinnedOrder(null);
      return;
    }
    setPinnedOrder(matches.map((item) => item.company.id));
    setExpandedId(row.company.id);
    loader.fetchBoard(row, false);
  }

  function handleSort(column: SortColumn) {
    const next = nextSortState(filters.sortBy, filters.sortDir, column);
    updateFilters({ ...filters, ...next });
  }

  function handlePageChange(nextPage: number) {
    loader.cancelPendingBoards();
    setPinnedOrder(null);
    setExpandedId(null);
    setPage(nextPage);
  }

  function handleStartIndex() {
    once(() => runDirectoryIndex({ at: 'now' }));
  }

  const jobsNavCount = resolvedJobsNavCount(
    discovery.view,
    discovery.openingsSearch.data?.total,
    discovery.activeCompanySearch?.totalMatchingOpenings,
    counts.totalOpenings,
  );

  return (
    <PlaceScreen
      title="Companies"
      scrollKey="companies"
      contentClassName="mx-auto w-full max-w-6xl gap-5 px-4 py-5 desktop:px-8 desktop:py-8"
      footer={<AgentFooter placeholder="Ask about your jobs…" />}
    >
      <OnLeave run={handleCleanup} />
      <View ref={attachRoot} className="gap-4">
        <CompaniesIndexBar
          boardIndex={boardIndex}
          indexedBoards={counts.indexedBoards}
          totalOpenings={counts.totalOpenings}
          sweOpenings={counts.sweOpenings}
          totalBoards={totalDirectoryBoards}
          indexing={indexingActive}
          refusedReason={indexRefused?.reason}
          onStartIndex={handleStartIndex}
        />

        <CompaniesToolbar
          view={discovery.view}
          onViewChange={(nextView) => {
            loader.cancelPendingBoards();
            setPinnedOrder(null);
            setExpandedId(null);
            setPage(0);
            discovery.setView(nextView);
          }}
          companyCount={total}
          jobsCount={jobsNavCount}
          filters={filters}
          lensCounts={lensCounts}
          jobsSortBy={discovery.jobsSortBy}
          jobsSortDir={discovery.jobsSortDir}
          onFiltersChange={(next) => updateFilters(next)}
          onJobsSortOptionChange={(value) => discovery.handleJobsSortOption(value)}
          onCompanySortOptionChange={(value) =>
            updateFilters({ ...filters, ...parseSortOption(value) })
          }
          onCommitQuery={() => discovery.handleCommitQuery()}
        />

        <View className="h-10 flex-row items-center justify-between gap-2">
          <View className="min-w-0 shrink flex-row items-center gap-2">
            <Text
              variant="caption"
              tone="muted"
              role="status"
              className="min-w-0 shrink tabular-nums"
            >
              {discovery.view === 'jobs'
                ? jobsCountText(discovery.openingsSearch.data)
                : companiesCountText(total, start, visible.length)}
            </Text>
            {discovery.view === 'companies' && discovery.searchingIndexedCompanies ? (
              <Text variant="caption" tone="muted">
                Updating…
              </Text>
            ) : null}
          </View>
          {hasFilters ? (
            <Button size="compact" onPress={() => updateFilters(emptyCompanyFilters, true)}>
              Clear filters
            </Button>
          ) : null}
        </View>

        {discovery.view === 'jobs' ? (
          <AvailableJobsTable
            search={discovery.openingsSearch}
            currentKey={discovery.openingsQueryKey}
            sortBy={discovery.jobsSortBy}
            sortDir={discovery.jobsSortDir}
            onSort={(col) => discovery.handleJobsSort(col)}
            onPageChange={(nextPage) => discovery.handleJobsPageChange(nextPage)}
            onRetry={() => discovery.handleRetryOpenings()}
            onClearFilters={() => updateFilters(emptyCompanyFilters, true)}
            onStartIndex={handleStartIndex}
            indexing={indexingActive}
            hasFilters={hasFilters}
            softwareOnly={filters.softwareOnly}
            allJobs={allJobs}
            allFits={allFits}
            companiesByBoardId={companiesByBoardId}
          />
        ) : (
          <CompanyDirectoryPanel
            pageSize={pageSize}
            filters={filters}
            visible={visible}
            total={total}
            start={start}
            boundedPage={boundedPage}
            pageCount={pageCount}
            expandedId={expandedId}
            boardStates={loader.boardStates}
            searchingIndexed={discovery.searchingIndexedCompanies}
            hasStructuredFilters={hasStructuredFilters}
            hasFilters={hasFilters}
            allJobs={allJobs}
            onSort={handleSort}
            onToggleExpand={handleToggleExpand}
            onRefreshBoard={(row) => {
              loader.fetchBoard(row, true);
            }}
            onPageChange={handlePageChange}
            onClearFilters={() => updateFilters(emptyCompanyFilters, true)}
          />
        )}
      </View>
    </PlaceScreen>
  );
}
