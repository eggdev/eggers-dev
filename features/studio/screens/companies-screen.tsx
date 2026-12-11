import { AgentFooter } from '@features/studio/components/agent-footer';
import {
  companyLenses,
  emptyCompanyFilters,
  nextSortState,
  parseSortOption,
  postedFilterOptions,
  sizeFilterOptions,
  sortFilterOptions,
  sortOptionValue,
  workplaceFilterOptions,
} from '@features/studio/components/companies-filters';
import type {
  CompanyFilters,
  CompanyPostedFilter,
  CompanySizeFilter,
  CompanyWorkplaceFilter,
  SortColumn,
} from '@features/studio/components/companies-filters';
import {
  companyRowsOf,
  filterAndSortCompanyRows,
  lensCountsOf,
} from '@features/studio/components/companies-model';
import type { CompanyTableRow } from '@features/studio/components/companies-model';
import type { BoardLoadState } from '@features/studio/components/companies-nested-jobs';
import {
  emptyDirectoryCopy,
  isLiveCacheStale,
  optionValue,
  orderPinnedRows,
} from '@features/studio/components/companies-sort';
import { CompaniesTable } from '@features/studio/components/companies-table';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { Button } from '@repo/design-system/ui/button';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Select } from '@repo/design-system/ui/select';
import { Switch } from '@repo/design-system/ui/switch';
import { TableFooter, TableFrame } from '@repo/design-system/ui/table';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import { boardOf, boardUrlOf } from '@repo/jobs/contract/boards';
import { jobRecord } from '@repo/jobs/contract/jobs';
import { useStudioCompanies } from '@repo/jobs/ui/studio-companies';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { useRecords } from '@repo/sync/ui/sync-provider';
import { useCallback, useId, useRef, useState } from 'react';
import { View } from 'react-native';

const pageSize = 25;

export type BoardReader = (url: string, signal: AbortSignal) => Promise<BoardOpenings>;

export function CompaniesScreen({
  readBoardOpenings,
}: {
  readonly readBoardOpenings?: BoardReader;
}) {
  const { PlaceScreen, OnLeave } = useStudioRouter();
  const id = useId();
  const now = useDisplayClock();
  const companyDirectory = useStudioCompanies();
  const allJobs = useRecords(jobRecord);

  const [filters, setFilters] = useState<CompanyFilters>(emptyCompanyFilters);
  const [page, setPage] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pinnedOrder, setPinnedOrder] = useState<ReadonlyArray<string> | null>(null);
  const [boardStates, setBoardStates] = useState<ReadonlyMap<string, BoardLoadState>>(
    () => new Map(),
  );
  const controllers = useRef<Map<string, AbortController>>(new Map());

  const attachRoot = useCallback((node: View | null) => {
    if (node === null) {
      for (const controller of controllers.current.values()) {
        controller.abort();
      }
      controllers.current.clear();
    }
  }, []);

  const rows = companyRowsOf(
    companyDirectory,
    new Map(
      [...boardStates.entries()]
        .filter((entry): entry is [string, BoardLoadState & { readonly live: BoardOpenings }] =>
          Boolean(entry[1].live),
        )
        .map(([url, state]) => [url, state.live]),
    ),
    now,
  );

  const lensCounts = lensCountsOf(rows, now);
  const orderedMatches = filterAndSortCompanyRows(rows, filters, now);
  const matches =
    expandedId !== null && pinnedOrder !== null
      ? orderPinnedRows(orderedMatches, pinnedOrder)
      : orderedMatches;
  const total = matches.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const boundedPage = Math.max(0, Math.min(page, pageCount - 1));
  const start = boundedPage * pageSize;
  const visible = matches.slice(start, start + pageSize);
  const countLabel = total === 1 ? '1 company' : `${total.toLocaleString('en-US')} companies`;

  function cancelPendingBoards() {
    if (controllers.current.size === 0) {
      return;
    }
    const abortedKeys = new Set(controllers.current.keys());
    for (const controller of controllers.current.values()) {
      controller.abort();
    }
    controllers.current.clear();
    setBoardStates((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const key of abortedKeys) {
        const entry = next.get(key);
        if (entry?.status === 'loading') {
          next.set(key, { status: entry.live ? 'ready' : 'idle', live: entry.live });
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }

  const updateFilters = (next: CompanyFilters) => {
    cancelPendingBoards();
    setPinnedOrder(null);
    setExpandedId(null);
    setPage(0);
    setFilters(next);
  };

  const goToPage = (nextPage: number) => {
    cancelPendingBoards();
    setPinnedOrder(null);
    setExpandedId(null);
    setPage(nextPage);
  };

  const hasStructuredFilters =
    filters.lens !== 'all' ||
    filters.size !== 'all' ||
    filters.posted !== 'any' ||
    filters.workplace !== 'all' ||
    filters.softwareOnly;

  const hasFilters = filters.query.trim() !== '' || hasStructuredFilters;

  async function fetchBoard(row: CompanyTableRow, force = false) {
    if (!readBoardOpenings || !row.company.board) {
      return;
    }
    const board = boardOf(row.company.board.url);
    if (!board) {
      return;
    }
    const canonicalUrl = boardUrlOf(board);
    const key = canonicalUrl.toLowerCase();
    const existing = boardStates.get(key);
    const freshLive = Boolean(
      existing?.live && !isLiveCacheStale(existing.live, row.company.summary),
    );
    const inFlight = existing?.status === 'loading' && controllers.current.has(key);
    if (!force && (inFlight || freshLive)) {
      return;
    }
    const freshStored = (prevLive: BoardOpenings | null | undefined) =>
      prevLive && !isLiveCacheStale(prevLive, row.company.summary) ? prevLive : null;
    controllers.current.get(key)?.abort();
    const controller = new AbortController();
    controllers.current.set(key, controller);
    setBoardStates(
      (prev) =>
        new Map([...prev, [key, { status: 'loading', live: freshStored(prev.get(key)?.live) }]]),
    );
    try {
      const live = await readBoardOpenings(canonicalUrl, controller.signal);
      if (controllers.current.get(key) === controller) {
        controllers.current.delete(key);
      }
      if (!controller.signal.aborted) {
        setBoardStates((prev) => new Map([...prev, [key, { status: 'ready', live }]]));
      }
    } catch {
      if (controllers.current.get(key) === controller) {
        controllers.current.delete(key);
      }
      if (!controller.signal.aborted) {
        setBoardStates(
          (prev) =>
            new Map([...prev, [key, { status: 'failed', live: freshStored(prev.get(key)?.live) }]]),
        );
      }
    }
  }

  function handleToggleExpand(row: CompanyTableRow) {
    cancelPendingBoards();
    if (expandedId === row.company.id) {
      setExpandedId(null);
      setPinnedOrder(null);
      return;
    }
    setPinnedOrder(matches.map((item) => item.company.id));
    setExpandedId(row.company.id);
    fetchBoard(row, false);
  }

  function handleSort(column: SortColumn) {
    const next = nextSortState(filters.sortBy, filters.sortDir, column);
    updateFilters({ ...filters, ...next });
  }

  return (
    <PlaceScreen
      title="Companies"
      scrollKey="companies"
      contentClassName="mx-auto w-full max-w-6xl gap-5 px-4 py-5 desktop:px-8 desktop:py-8"
      footer={<AgentFooter placeholder="Ask about your jobs…" />}
    >
      <OnLeave run={cancelPendingBoards} />
      <View ref={attachRoot} className="gap-4">
        <Nav variant="top" aria-label="Company views" className="flex-wrap">
          {companyLenses.map((lens) => (
            <NavItem
              key={lens.id}
              label={lens.label}
              count={lensCounts[lens.id].toLocaleString('en-US')}
              selected={filters.lens === lens.id}
              onPress={() => updateFilters({ ...filters, lens: lens.id })}
            />
          ))}
        </Nav>

        <View className="gap-3">
          <TextField
            label="Search companies"
            placeholder="Name, website, sector, or role"
            value={filters.query}
            onChangeText={(query) => updateFilters({ ...filters, query })}
            inputMode="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect={false}
          />
          <View className="flex-row flex-wrap items-end gap-3">
            <View className="min-w-36 flex-1 gap-1.5">
              <FieldLabel htmlFor={`${id}-size`}>Company size</FieldLabel>
              <Select
                id={`${id}-size`}
                aria-label="Company size"
                value={filters.size}
                options={sizeFilterOptions}
                onChange={(value) =>
                  updateFilters({
                    ...filters,
                    size: optionValue<CompanySizeFilter>(sizeFilterOptions, value, 'all'),
                  })
                }
              />
            </View>
            <View className="min-w-36 flex-1 gap-1.5">
              <FieldLabel htmlFor={`${id}-posted`}>Freshness</FieldLabel>
              <Select
                id={`${id}-posted`}
                aria-label="Freshness"
                value={filters.posted}
                options={postedFilterOptions}
                onChange={(value) =>
                  updateFilters({
                    ...filters,
                    posted: optionValue<CompanyPostedFilter>(postedFilterOptions, value, 'any'),
                  })
                }
              />
            </View>
            <View className="min-w-36 flex-1 gap-1.5">
              <FieldLabel htmlFor={`${id}-workplace`}>Workplace</FieldLabel>
              <Select
                id={`${id}-workplace`}
                aria-label="Workplace"
                value={filters.workplace}
                options={workplaceFilterOptions}
                onChange={(value) =>
                  updateFilters({
                    ...filters,
                    workplace: optionValue<CompanyWorkplaceFilter>(
                      workplaceFilterOptions,
                      value,
                      'all',
                    ),
                  })
                }
              />
            </View>
            <View className="min-w-36 flex-1 gap-1.5 desktop:hidden">
              <FieldLabel htmlFor={`${id}-sort`}>Sort by</FieldLabel>
              <Select
                id={`${id}-sort`}
                aria-label="Sort by"
                value={sortOptionValue(filters.sortBy, filters.sortDir)}
                options={sortFilterOptions}
                onChange={(value) => updateFilters({ ...filters, ...parseSortOption(value) })}
              />
            </View>
            <View className="h-11 min-w-44 justify-center">
              <Switch
                label="Software roles only"
                checked={filters.softwareOnly}
                onCheckedChange={(softwareOnly) => updateFilters({ ...filters, softwareOnly })}
              />
            </View>
          </View>
        </View>

        <View className="h-10 flex-row items-center justify-between gap-2">
          <Text
            variant="caption"
            tone="muted"
            role="status"
            className="min-w-0 shrink tabular-nums"
          >
            {total > pageSize
              ? `${start + 1}–${start + visible.length} of ${countLabel}`
              : countLabel}
          </Text>
          {hasFilters ? (
            <Button size="compact" onPress={() => updateFilters(emptyCompanyFilters)}>
              Clear filters
            </Button>
          ) : null}
        </View>

        {visible.length > 0 ? (
          <TableFrame>
            <CompaniesTable
              bodyKey={`${filters.lens}|${filters.size}|${filters.posted}|${filters.workplace}|${filters.softwareOnly}|${filters.sortBy}|${filters.sortDir}|${boundedPage}|${filters.query}`}
              rows={visible}
              sortBy={filters.sortBy}
              sortDir={filters.sortDir}
              onSort={handleSort}
              expandedId={expandedId}
              boardStates={boardStates}
              defaultSoftwareOnly={filters.softwareOnly}
              onToggleExpand={handleToggleExpand}
              onRefreshBoard={(row) => {
                fetchBoard(row, true);
              }}
              allJobs={allJobs}
            />
            {total > pageSize ? (
              <TableFooter>
                <Text variant="caption" tone="muted" className="tabular-nums">
                  {`Page ${boundedPage + 1} of ${pageCount}`}
                </Text>
                <View className="flex-row gap-2">
                  <Button
                    size="small"
                    disabled={boundedPage === 0}
                    onPress={() => goToPage(boundedPage - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    size="small"
                    disabled={start + visible.length >= total}
                    onPress={() => goToPage(boundedPage + 1)}
                  >
                    Next
                  </Button>
                </View>
              </TableFooter>
            ) : null}
          </TableFrame>
        ) : (
          <View className="items-start gap-3 rounded-surface border border-line bg-surface px-5 py-6">
            <Text tone="muted">
              {emptyDirectoryCopy(filters.query, hasStructuredFilters, hasFilters)}
            </Text>
            {hasFilters ? (
              <Button size="small" onPress={() => updateFilters(emptyCompanyFilters)}>
                Clear filters
              </Button>
            ) : null}
          </View>
        )}
      </View>
    </PlaceScreen>
  );
}
