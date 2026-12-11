import { expect, test } from 'bun:test';

import { Badge } from '@repo/design-system/ui/badge';
import { Skeleton } from '@repo/design-system/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableExpandedRow,
  TableFooter,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/design-system/ui/table';
import { jobsClient } from '@repo/jobs/runtime/client';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';

test('Clutch Table primitives render semantic headings, aria-sort, expanded rows, Badges, and Skeletons', async () => {
  let sorted = 0;
  const live = await renderLive(
    () => (
      <TableFrame>
        <Table caption="Companies test table">
          <TableHeader>
            <TableRow>
              <TableHead
                sortDirection="desc"
                onSort={() => {
                  sorted++;
                }}
              >
                Company
              </TableHead>
              <TableHead align="right">Open roles</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow selected>
              <TableCell>
                <span>Stripe</span>
                <Badge variant="success" dot>
                  Active
                </Badge>
                <Badge variant="info" size="sm">
                  Remote
                </Badge>
              </TableCell>
              <TableCell align="right">12</TableCell>
            </TableRow>
            <TableExpandedRow colSpan={2}>
              <Skeleton className="h-4 w-32" />
            </TableExpandedRow>
          </TableBody>
        </Table>
        <TableFooter>
          <span>1–1 of 1</span>
        </TableFooter>
      </TableFrame>
    ),
    poolState({ lastSyncId: 1, tables: {}, groups: [] }),
    jobsClient.localChanges,
    jobsClient.contract,
  );
  try {
    const caption = live.container.querySelector('caption');
    expect(caption?.textContent).toBe('Companies test table');
    const heads = live.container.querySelectorAll('th[scope="col"]');
    expect(heads).toHaveLength(2);
    expect(heads[0]?.getAttribute('aria-sort')).toBe('descending');
    expect(heads[1]?.getAttribute('aria-sort')).toBeNull();
    const sortButton = heads[0]?.querySelector('button');
    expect(sortButton?.getAttribute('type')).toBe('button');
    await live.change(() => sortButton?.click());
    expect(sorted).toBe(1);
    expect(live.container.querySelector('td[colspan="2"]')).not.toBeNull();
    expect(live.container.textContent).toContain('Stripe');
    expect(live.container.textContent).toContain('Active');
    expect(live.container.textContent).toContain('1–1 of 1');
  } finally {
    await live.unmount();
  }
});
