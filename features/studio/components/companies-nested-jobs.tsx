import type { CompanyTableRow } from '@features/studio/components/companies-model';
import { NestedJobsContent } from '@features/studio/components/companies-nested-row';
import type {
  NestedOpeningSource,
  NestedSort,
} from '@features/studio/components/companies-nested-row';
import { isLiveCacheStale } from '@features/studio/components/companies-sort';
import type { CompanyOpeningRow } from '@features/studio/components/company-openings-table';
import {
  postedTime,
  savedOpeningRows,
  trackedOpeningRows,
} from '@features/studio/components/company-openings-table.model';
import { searchWords } from '@features/studio/components/jobs-list';
import { externalLink } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { Skeleton } from '@repo/design-system/ui/skeleton';
import { TableFrame } from '@repo/design-system/ui/table';
import { Text } from '@repo/design-system/ui/text';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import { boardOf } from '@repo/jobs/contract/boards';
import type { Job } from '@repo/jobs/contract/jobs';
import { isSoftwareRole } from '@repo/jobs/contract/software-roles';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { useState } from 'react';
import { View } from 'react-native';

export type BoardLoadState = {
  readonly status: 'idle' | 'loading' | 'ready' | 'failed';
  readonly live: BoardOpenings | null;
};

const nestedPageSize = 10;

function sortRows(
  rows: ReadonlyArray<CompanyOpeningRow>,
  sortBy: NestedSort,
  sortDir: 'asc' | 'desc',
) {
  return rows.toSorted((a, b) => {
    const titleOrder = a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
    if (sortBy === 'title') {
      return sortDir === 'asc' ? titleOrder : -titleOrder;
    }
    const left = postedTime(a.postedAt);
    const right = postedTime(b.postedAt);
    if (left === undefined && right === undefined) {
      return titleOrder;
    }
    if (left === undefined) {
      return 1;
    }
    if (right === undefined) {
      return -1;
    }
    return (sortDir === 'asc' ? left - right : right - left) || titleOrder;
  });
}

function filterOpenings(
  openings: ReadonlyArray<CompanyOpeningRow>,
  sweOnly: boolean,
  words: ReadonlyArray<string>,
) {
  return openings.filter((opening) => {
    if (sweOnly && !isSoftwareRole(opening.title, opening.department)) {
      return false;
    }
    if (words.length === 0) {
      return true;
    }
    const text = [opening.title, opening.place, opening.department, opening.workplace]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

function subtitleOf(
  row: CompanyTableRow,
  state: BoardLoadState,
  sweCount: number,
  openCount: number,
  parsedBoard: boolean,
): string {
  const { company } = row;
  if (state.live) {
    return `${sweCount} software · ${openCount} total on ${company.board?.provider}`;
  }
  if (parsedBoard) {
    return `${company.jobs.length} tracked in Studio`;
  }
  return `${company.board?.provider ?? 'External'} board · ${company.jobs.length} tracked in Studio`;
}

function noOpeningsCopy(row: CompanyTableRow, parsedBoard: boolean): string {
  if (parsedBoard) {
    return 'This employer currently lists no openings on this board.';
  }
  if (row.company.board) {
    return `${row.company.board.provider} does not publish a public JSON feed here.`;
  }
  return 'No live ATS feed on file for this company yet.';
}

function nextNestedDir(
  sortBy: NestedSort,
  sortDir: 'asc' | 'desc',
  clicked: NestedSort,
): 'asc' | 'desc' {
  if (sortBy === clicked) {
    return sortDir === 'desc' ? 'asc' : 'desc';
  }
  return clicked === 'title' ? 'asc' : 'desc';
}

function NoOpeningsBanner({
  row,
  parsedBoard,
}: {
  readonly row: CompanyTableRow;
  readonly parsedBoard: boolean;
}) {
  const { ExternalLink } = useStudioRouter();
  const { company } = row;
  const careersUrl = webAddressOf(company.careers);
  const boardHref = webAddressOf(company.board?.url ?? '');
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-surface border border-line bg-surface px-4 py-4">
      <Text variant="caption" tone="muted">
        {noOpeningsCopy(row, parsedBoard)}
      </Text>
      <View className="flex-row flex-wrap items-center gap-3">
        {boardHref ? (
          <ExternalLink href={boardHref} className={externalLink}>
            {`${company.board?.provider ?? 'Board'} jobs`}
          </ExternalLink>
        ) : null}
        {careersUrl && careersUrl !== boardHref ? (
          <ExternalLink href={careersUrl} className={externalLink}>
            Careers page
          </ExternalLink>
        ) : null}
      </View>
    </View>
  );
}

function NestedJobsHeader({
  row,
  state,
  sweCount,
  openCount,
  parsedBoard,
  loading,
  onRefresh,
}: {
  readonly row: CompanyTableRow;
  readonly state: BoardLoadState;
  readonly sweCount: number;
  readonly openCount: number;
  readonly parsedBoard: boolean;
  readonly loading: boolean;
  readonly onRefresh: () => void;
}) {
  const { Link } = useStudioRouter();
  const { company } = row;
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-2">
      <View className="min-w-0 gap-0.5">
        <Text variant="label" className="font-semibold">
          {`${company.name} roles`}
        </Text>
        <Text variant="caption" tone="muted" className="tabular-nums">
          {subtitleOf(row, state, sweCount, openCount, parsedBoard)}
        </Text>
      </View>
      <View className="flex-row flex-wrap items-center gap-2">
        {parsedBoard ? (
          <Button
            size="compact"
            onPress={onRefresh}
            disabled={loading}
            aria-label={`Refresh roles for ${company.name}`}
          >
            {state.status === 'failed' ? 'Try again' : 'Refresh'}
          </Button>
        ) : null}
        <Link href={studioPaths.company(company.id)}>
          <Button size="compact">Open org page</Button>
        </Link>
      </View>
    </View>
  );
}

function NestedEmptyBanner({
  row,
  parsedBoard,
  status,
  staleLive,
  onRefresh,
}: {
  readonly row: CompanyTableRow;
  readonly parsedBoard: boolean;
  readonly status: BoardLoadState['status'];
  readonly staleLive: boolean;
  readonly onRefresh: () => void;
}) {
  if (
    parsedBoard &&
    staleLive &&
    status !== 'failed' &&
    (row.company.summary?.totalOpenings ?? 0) > 0
  ) {
    return (
      <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-surface border border-line bg-surface px-4 py-4">
        <Text variant="caption" tone="muted">
          Hiring summary updated. Refresh to load the latest openings.
        </Text>
        <Button size="compact" onPress={onRefresh}>
          Refresh
        </Button>
      </View>
    );
  }
  if (!parsedBoard || status === 'ready') {
    return <NoOpeningsBanner row={row} parsedBoard={parsedBoard} />;
  }
  return null;
}

/** Expandable nested jobs table rendered inside a company row drawer. */
export function CompaniesNestedJobs({
  row,
  state,
  defaultSoftwareOnly,
  initialRoleQuery,
  onRefresh,
  allJobs,
}: {
  readonly row: CompanyTableRow;
  readonly state: BoardLoadState;
  readonly defaultSoftwareOnly: boolean;
  readonly initialRoleQuery?: string;
  readonly onRefresh: () => void;
  readonly allJobs: ReadonlyArray<Job>;
}) {
  const { company } = row;
  const now = useDisplayClock();
  const [roleQuery, setRoleQuery] = useState(initialRoleQuery ?? '');
  const [sweOnly, setSweOnly] = useState(defaultSoftwareOnly);
  const [sortBy, setSortBy] = useState<NestedSort>('newest');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);

  const parsedBoard = company.board ? boardOf(company.board.url) : undefined;
  const staleLive = isLiveCacheStale(state.live, company.summary);
  const activeLive = state.live && !staleLive ? state.live : null;
  const effectiveState: BoardLoadState = { status: state.status, live: activeLive };
  const source: NestedOpeningSource | undefined = parsedBoard
    ? { board: parsedBoard, company: company.name }
    : undefined;
  const openings: Array<CompanyOpeningRow> =
    parsedBoard && activeLive
      ? savedOpeningRows(company.name, parsedBoard, activeLive.openings, allJobs)
      : trackedOpeningRows(company.jobs, now);

  const jobsById = new Map(allJobs.map((job) => [job.id, job]));
  const fitsByJobId = new Map(company.fits.map((fit) => [fit.id, fit]));
  const filtered = sortRows(
    filterOpenings(openings, sweOnly, searchWords(roleQuery)),
    sortBy,
    sortDir,
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / nestedPageSize));
  const boundedPage = Math.max(0, Math.min(page, pageCount - 1));
  const start = boundedPage * nestedPageSize;
  const visible = filtered.slice(start, start + nestedPageSize);
  const sweCount = openings.filter((item) => isSoftwareRole(item.title, item.department)).length;

  const loading = Boolean(parsedBoard && effectiveState.status === 'loading');
  const initialLoading = loading && !activeLive && openings.length === 0;

  return (
    <View className="gap-3">
      <NestedJobsHeader
        row={row}
        state={effectiveState}
        sweCount={sweCount}
        openCount={openings.length}
        parsedBoard={Boolean(parsedBoard)}
        loading={loading}
        onRefresh={onRefresh}
      />

      {effectiveState.status === 'failed' ? (
        <View
          role="alert"
          className="flex-row flex-wrap items-center justify-between gap-2 rounded-control bg-error-tint px-3 py-2"
        >
          <Text variant="caption" className="text-error-fg">
            {activeLive
              ? 'Could not reach the board just now. Showing the last fetched roles.'
              : 'The job board is unavailable right now.'}
          </Text>
          <Button size="compact" onPress={onRefresh}>
            Try again
          </Button>
        </View>
      ) : null}

      {initialLoading ? (
        <View className="gap-2">
          <Text role="status" variant="caption" tone="muted">
            {`Reading ${company.name}’s job board…`}
          </Text>
          <TableFrame>
            <View className="gap-3 p-4">
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-5 w-2/3" />
            </View>
          </TableFrame>
        </View>
      ) : (
        <>
          {loading ? (
            <Text role="status" variant="caption" tone="muted">
              Refreshing live board openings…
            </Text>
          ) : null}
          {openings.length === 0 ? (
            <NestedEmptyBanner
              row={row}
              parsedBoard={Boolean(parsedBoard)}
              status={effectiveState.status}
              staleLive={staleLive}
              onRefresh={onRefresh}
            />
          ) : (
            <NestedJobsContent
              companyName={company.name}
              sweOnly={sweOnly}
              sweCount={sweCount}
              totalOpenings={openings.length}
              roleQuery={roleQuery}
              sortBy={sortBy}
              sortDir={sortDir}
              visible={visible}
              filteredCount={filtered.length}
              start={start}
              boundedPage={boundedPage}
              pageCount={pageCount}
              source={source}
              jobsById={jobsById}
              fitsByJobId={fitsByJobId}
              onRoleQueryChange={(text) => {
                setPage(0);
                setRoleQuery(text);
              }}
              onSweOnlyChange={(checked) => {
                setPage(0);
                setSweOnly(checked);
              }}
              onResetFilters={() => {
                setSweOnly(false);
                setRoleQuery('');
                setPage(0);
              }}
              onToggleSort={(col) => {
                setPage(0);
                setSortDir(nextNestedDir(sortBy, sortDir, col));
                setSortBy(col);
              }}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </View>
  );
}
