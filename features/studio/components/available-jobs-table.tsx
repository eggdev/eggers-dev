import {
  AvailableJobRow,
  resolveAvailableJobRows,
} from '@features/studio/components/available-jobs-row';
import type { BoardSearchSnapshot } from '@features/studio/components/board-search-store';
import type { SortOrder } from '@features/studio/components/companies-filters';
import type { CompanyTableRow } from '@features/studio/components/companies-model';
import { Button } from '@repo/design-system/ui/button';
import { Skeleton } from '@repo/design-system/ui/skeleton';
import {
  Table,
  TableBody,
  TableFooter,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/design-system/ui/table';
import type { SortDirection } from '@repo/design-system/ui/table';
import { Text } from '@repo/design-system/ui/text';
import type { BoardOpeningSearchResult, OpeningSortColumn } from '@repo/jobs/contract/board-search';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { View } from 'react-native';

function sortDirFor(
  active: OpeningSortColumn,
  dir: SortOrder,
  target: OpeningSortColumn,
): SortDirection {
  return active === target ? dir : false;
}

function EmptyAvailableJobs({
  indexedOpenings,
  indexing,
  hasFilters,
  errorBanner,
  onStartIndex,
  onClearFilters,
}: {
  readonly indexedOpenings: number;
  readonly indexing: boolean;
  readonly hasFilters: boolean;
  readonly errorBanner: React.ReactNode;
  readonly onStartIndex: () => void;
  readonly onClearFilters: () => void;
}) {
  const needsIndex = indexedOpenings === 0;
  return (
    <View className="gap-3">
      {errorBanner}
      <View className="items-start gap-3 rounded-surface border border-line bg-surface px-5 py-6">
        <Text tone="muted" className="text-pretty">
          {needsIndex
            ? 'No job boards have been indexed yet. Index live boards to browse and search every open role across the directory.'
            : 'No available jobs match these filters.'}
        </Text>
        {needsIndex ? (
          <Button size="small" variant="primary" disabled={indexing} onPress={onStartIndex}>
            {indexing ? 'Indexing live boards…' : 'Index live boards'}
          </Button>
        ) : null}
        {!needsIndex && hasFilters ? (
          <Button size="small" onPress={onClearFilters}>
            Clear filters
          </Button>
        ) : null}
      </View>
    </View>
  );
}

/**
 * First-class sortable, paginated data table displaying every active ATS opening matching the
 * owner's current query and filters across all indexed boards, with one-click Add to Jobs.
 */
export function AvailableJobsTable({
  search,
  currentKey,
  sortBy,
  sortDir,
  onSort,
  onPageChange,
  onRetry,
  onClearFilters,
  onStartIndex,
  indexing,
  hasFilters,
  softwareOnly,
  allJobs,
  allFits,
  companiesByBoardId,
}: {
  readonly search: BoardSearchSnapshot<BoardOpeningSearchResult>;
  readonly currentKey: string;
  readonly sortBy: OpeningSortColumn;
  readonly sortDir: SortOrder;
  readonly onSort: (col: OpeningSortColumn) => void;
  readonly onPageChange: (nextPage: number) => void;
  readonly onRetry: () => void;
  readonly onClearFilters: () => void;
  readonly onStartIndex: () => void;
  readonly indexing: boolean;
  readonly hasFilters: boolean;
  readonly softwareOnly: boolean;
  readonly allJobs: ReadonlyArray<Job>;
  readonly allFits: ReadonlyArray<Fit>;
  readonly companiesByBoardId: ReadonlyMap<string, CompanyTableRow>;
}) {
  const now = useDisplayClock();
  const { data } = search;
  const jobsById = new Map(allJobs.map((job) => [job.id, job]));
  const fitsByJobId = new Map(allFits.map((fit) => [fit.id, fit]));

  if (search.status === 'loading' && !data) {
    return (
      <View className="gap-3 rounded-surface border border-line bg-surface p-4">
        <Text variant="caption" tone="muted">
          Searching available jobs…
        </Text>
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-5 w-4/5" />
        <Skeleton className="h-5 w-2/3" />
      </View>
    );
  }

  const errorBanner =
    search.status === 'failed' ? (
      <View
        role="alert"
        className="flex-row flex-wrap items-center justify-between gap-2 rounded-control bg-error-tint px-3 py-2"
      >
        <Text variant="caption" className="text-error-fg">
          Could not search available jobs just now.
        </Text>
        <Button size="compact" onPress={onRetry}>
          Try again
        </Button>
      </View>
    ) : null;

  if (!data) {
    return errorBanner;
  }

  if (data.total === 0) {
    return (
      <EmptyAvailableJobs
        indexedOpenings={data.indexedOpenings}
        indexing={indexing}
        hasFilters={hasFilters}
        errorBanner={errorBanner}
        onStartIndex={onStartIndex}
        onClearFilters={onClearFilters}
      />
    );
  }

  const rows = resolveAvailableJobRows(data.openings, allJobs);
  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));
  const updating = search.status === 'loading' && search.dataKey !== currentKey;

  return (
    <View className="gap-3">
      {errorBanner}
      <TableFrame>
        {updating ? (
          <View className="border-b border-line bg-bg px-4 py-1.5">
            <Text variant="caption" tone="muted">
              Updating…
            </Text>
          </View>
        ) : null}
        <Table caption="Available jobs">
          <TableHeader>
            <TableRow>
              <TableHead
                sortDirection={sortDirFor(sortBy, sortDir, 'title')}
                onSort={() => onSort('title')}
              >
                Role
              </TableHead>
              <TableHead
                className="hidden desktop:table-cell desktop:w-44"
                sortDirection={sortDirFor(sortBy, sortDir, 'company')}
                onSort={() => onSort('company')}
              >
                Company
              </TableHead>
              <TableHead className="hidden desktop:table-cell desktop:w-48">Location</TableHead>
              <TableHead
                className="hidden desktop:table-cell desktop:w-36"
                sortDirection={sortDirFor(sortBy, sortDir, 'pay')}
                onSort={() => onSort('pay')}
              >
                Pay
              </TableHead>
              <TableHead
                className="hidden desktop:table-cell desktop:w-28"
                sortDirection={sortDirFor(sortBy, sortDir, 'newest')}
                onSort={() => onSort('newest')}
              >
                Listed
              </TableHead>
              <TableHead align="right" className="w-28">
                Action
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((opening) => (
              <AvailableJobRow
                key={`${opening.boardId}:${opening.id}`}
                opening={opening}
                companyRow={companiesByBoardId.get(opening.boardId)}
                softwareOnly={softwareOnly}
                now={now}
                job={opening.studioJobId ? jobsById.get(opening.studioJobId) : undefined}
                fit={opening.studioJobId ? fitsByJobId.get(opening.studioJobId) : undefined}
              />
            ))}
          </TableBody>
        </Table>
        {data.total > data.pageSize ? (
          <TableFooter>
            <Text variant="caption" tone="muted" className="tabular-nums">
              {`Page ${data.page + 1} of ${pageCount}`}
            </Text>
            <View className="flex-row gap-2">
              <Button
                size="small"
                disabled={data.page === 0}
                onPress={() => onPageChange(data.page - 1)}
              >
                Previous
              </Button>
              <Button
                size="small"
                disabled={data.page + 1 >= pageCount}
                onPress={() => onPageChange(data.page + 1)}
              >
                Next
              </Button>
            </View>
          </TableFooter>
        ) : null}
      </TableFrame>
    </View>
  );
}
