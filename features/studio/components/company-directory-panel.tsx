import type { CompanyFilters, SortColumn } from '@features/studio/components/companies-filters';
import { matchesCompanyMetadataText } from '@features/studio/components/companies-model';
import type { CompanyTableRow } from '@features/studio/components/companies-model';
import type { BoardLoadState } from '@features/studio/components/companies-nested-jobs';
import { emptyDirectoryCopy } from '@features/studio/components/companies-sort';
import { CompaniesTable } from '@features/studio/components/companies-table';
import { searchWords } from '@features/studio/components/jobs-list';
import { Button } from '@repo/design-system/ui/button';
import { TableFooter, TableFrame } from '@repo/design-system/ui/table';
import { Text } from '@repo/design-system/ui/text';
import type { Job } from '@repo/jobs/contract/jobs';
import { View } from 'react-native';

/**
 * Renders the Companies directory table with pagination and empty states when browsing employers.
 */
export function CompanyDirectoryPanel({
  pageSize,
  filters,
  visible,
  total,
  start,
  boundedPage,
  pageCount,
  expandedId,
  boardStates,
  searchingIndexed,
  hasStructuredFilters,
  hasFilters,
  allJobs,
  onSort,
  onToggleExpand,
  onRefreshBoard,
  onPageChange,
  onClearFilters,
}: {
  readonly pageSize: number;
  readonly filters: CompanyFilters;
  readonly visible: ReadonlyArray<CompanyTableRow>;
  readonly total: number;
  readonly start: number;
  readonly boundedPage: number;
  readonly pageCount: number;
  readonly expandedId: string | null;
  readonly boardStates: ReadonlyMap<string, BoardLoadState>;
  readonly searchingIndexed: boolean;
  readonly hasStructuredFilters: boolean;
  readonly hasFilters: boolean;
  readonly allJobs: ReadonlyArray<Job>;
  readonly onSort: (column: SortColumn) => void;
  readonly onToggleExpand: (row: CompanyTableRow) => void;
  readonly onRefreshBoard: (row: CompanyTableRow) => void;
  readonly onPageChange: (nextPage: number) => void;
  readonly onClearFilters: () => void;
}) {
  const trimmedQuery = filters.query.trim();
  const words = searchWords(trimmedQuery);
  const roleQueryForRow = (row: CompanyTableRow) =>
    trimmedQuery && !matchesCompanyMetadataText(row, words) ? trimmedQuery : '';

  if (visible.length === 0) {
    return (
      <View className="items-start gap-3 rounded-surface border border-line bg-surface px-5 py-6">
        <Text tone="muted">
          {searchingIndexed
            ? 'Searching indexed roles…'
            : emptyDirectoryCopy(filters.query, hasStructuredFilters, hasFilters)}
        </Text>
        {hasFilters ? (
          <Button size="small" onPress={onClearFilters}>
            Clear filters
          </Button>
        ) : null}
      </View>
    );
  }

  return (
    <TableFrame>
      <CompaniesTable
        bodyKey={`${filters.lens}|${filters.size}|${filters.posted}|${filters.workplace}|${filters.softwareOnly}|${filters.hasPay}|${filters.sortBy}|${filters.sortDir}|${boundedPage}|${filters.query}`}
        rows={visible}
        sortBy={filters.sortBy}
        sortDir={filters.sortDir}
        onSort={onSort}
        expandedId={expandedId}
        boardStates={boardStates}
        defaultSoftwareOnly={filters.softwareOnly}
        roleQueryForRow={roleQueryForRow}
        onToggleExpand={onToggleExpand}
        onRefreshBoard={onRefreshBoard}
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
              onPress={() => onPageChange(boundedPage - 1)}
            >
              Previous
            </Button>
            <Button
              size="small"
              disabled={start + visible.length >= total}
              onPress={() => onPageChange(boundedPage + 1)}
            >
              Next
            </Button>
          </View>
        </TableFooter>
      ) : null}
    </TableFrame>
  );
}
