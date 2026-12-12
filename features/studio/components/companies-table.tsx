import type { SortColumn, SortOrder } from '@features/studio/components/companies-filters';
import type { CompanyTableRow } from '@features/studio/components/companies-model';
import type { BoardLoadState } from '@features/studio/components/companies-nested-jobs';
import { CompanyDirectoryRow } from '@features/studio/components/companies-table-row';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@repo/design-system/ui/table';
import type { SortDirection } from '@repo/design-system/ui/table';
import type { Job } from '@repo/jobs/contract/jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';

function sortDirFor(active: SortColumn, dir: SortOrder, target: SortColumn): SortDirection {
  return active === target ? dir : false;
}

/**
 * Primary Companies portal data table built on `@repo/design-system/ui/table` with
 * sortable columns, compact phone layout, and expandable nested org jobs drawers.
 */
export function CompaniesTable({
  bodyKey,
  rows,
  sortBy,
  sortDir,
  onSort,
  expandedId,
  boardStates,
  defaultSoftwareOnly,
  roleQueryForRow,
  onToggleExpand,
  onRefreshBoard,
  allJobs,
}: {
  readonly bodyKey?: string;
  readonly rows: ReadonlyArray<CompanyTableRow>;
  readonly sortBy: SortColumn;
  readonly sortDir: SortOrder;
  readonly onSort: (column: SortColumn) => void;
  readonly expandedId: string | null;
  readonly boardStates: ReadonlyMap<string, BoardLoadState>;
  readonly defaultSoftwareOnly: boolean;
  readonly roleQueryForRow?: (row: CompanyTableRow) => string;
  readonly onToggleExpand: (row: CompanyTableRow) => void;
  readonly onRefreshBoard: (row: CompanyTableRow) => void;
  readonly allJobs: ReadonlyArray<Job>;
}) {
  const now = useDisplayClock();

  return (
    <Table caption="Company directory">
      <TableHeader>
        <TableRow>
          <TableHead
            sortDirection={sortDirFor(sortBy, sortDir, 'company')}
            onSort={() => onSort('company')}
          >
            Company
          </TableHead>
          <TableHead
            className="hidden desktop:table-cell desktop:w-32"
            sortDirection={sortDirFor(sortBy, sortDir, 'size')}
            onSort={() => onSort('size')}
          >
            Size
          </TableHead>
          <TableHead
            className="hidden desktop:table-cell desktop:w-36"
            sortDirection={sortDirFor(sortBy, sortDir, 'roles')}
            onSort={() => onSort('roles')}
          >
            Roles
          </TableHead>
          <TableHead
            className="hidden desktop:table-cell desktop:w-28"
            sortDirection={sortDirFor(sortBy, sortDir, 'newest')}
            onSort={() => onSort('newest')}
          >
            Newest SWE
          </TableHead>
          <TableHead
            className="hidden desktop:table-cell desktop:w-52"
            sortDirection={sortDirFor(sortBy, sortDir, 'fit')}
            onSort={() => onSort('fit')}
          >
            Workplace & Fit
          </TableHead>
          <TableHead align="right" className="w-28">
            Actions
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody key={bodyKey}>
        {rows.map((row) => {
          const { company } = row;
          const boardState: BoardLoadState = (company.board &&
            boardStates.get(company.board.url.toLowerCase())) || {
            status: 'idle',
            live: null,
          };

          return (
            <CompanyDirectoryRow
              key={company.id}
              row={row}
              now={now}
              expanded={expandedId === company.id}
              boardState={boardState}
              defaultSoftwareOnly={defaultSoftwareOnly}
              initialRoleQuery={roleQueryForRow?.(row)}
              onToggleExpand={onToggleExpand}
              onRefreshBoard={onRefreshBoard}
              allJobs={allJobs}
            />
          );
        })}
      </TableBody>
    </Table>
  );
}
