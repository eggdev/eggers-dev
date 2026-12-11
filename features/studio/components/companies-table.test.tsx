import { expect, test } from 'bun:test';

import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { CompaniesScreen } from '@features/studio/screens/companies-screen';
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
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import { jobsClient } from '@repo/jobs/runtime/client';
import { companyDirectory } from '@repo/jobs/ui/company-directory';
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

const router: StudioRouter = {
  Link: ({ href, children }) => <a href={href}>{children}</a>,
  ExternalLink: ({ href, className, children }) => (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  navigate: () => {},
  OnLeave: () => null,
  publicPage: '/',
  PlaceScreen: ({ children }) => <div>{children}</div>,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });
  return { promise, resolve, reject };
}

function adyenFreshReader(): Promise<BoardOpenings> {
  return Promise.resolve({
    checkedAt: '2026-12-11T12:00:00Z',
    openings: [
      {
        id: 'fresh-swe',
        title: 'Staff Software Engineer',
        place: 'Amsterdam',
        department: 'Engineering',
        workplace: 'Hybrid',
        postedAt: '2026-12-11T11:30:00Z',
        url: 'https://job-boards.greenhouse.io/adyen/jobs/fresh-swe',
      },
    ],
  });
}

function buttonWithLabel(container: HTMLElement, label: string): HTMLElement {
  const found = container.querySelector(`[role="button"][aria-label="${label}"]`);
  if (!(found instanceof HTMLElement)) {
    throw new TypeError(`No button ${label}`);
  }
  return found;
}

function buttonWithText(container: HTMLElement, text: string): HTMLElement {
  const found = [...container.querySelectorAll('[role="button"]')].find(
    (element) => element.textContent?.trim() === text,
  );
  if (!(found instanceof HTMLElement)) {
    throw new TypeError(`No button with text ${text}`);
  }
  return found;
}

test('failed first board read renders error banner without claiming empty board, and aborted reads clean up and allow retry', async () => {
  const first = companyDirectory.find((c) => c.status === 'board' && c.name === '0x');
  const second = companyDirectory.find((c) => c.status === 'board' && c.name === '1Password');
  if (first?.status !== 'board' || second?.status !== 'board') {
    throw new Error('Expected 0x and 1Password boards in directory.');
  }

  const signals: Array<{ url: string; signal: AbortSignal }> = [];
  const pendingReads = new Map<string, ReturnType<typeof deferred<BoardOpenings>>>();
  let mode: 'fail-first' | 'defer-then-resolve' = 'fail-first';

  const reader = (url: string, signal: AbortSignal): Promise<BoardOpenings> => {
    signals.push({ url, signal });
    if (mode === 'fail-first') {
      return Promise.reject(new Error('Network error'));
    }
    const next = deferred<BoardOpenings>();
    pendingReads.set(url, next);
    return next.promise;
  };

  const live = await renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <CompaniesScreen readBoardOpenings={reader} />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: {}, groups: ['org:org-test'] }),
    jobsClient.localChanges,
    jobsClient.contract,
  );
  let unmounted = false;
  try {
    // Failed first read must not say the employer has zero openings.
    await live.change(() =>
      buttonWithLabel(live.container, `Expand jobs for ${first.name}`).click(),
    );
    expect(live.container.textContent).toContain('The job board is unavailable right now.');
    expect(live.container.textContent).not.toContain(
      'This employer currently lists no openings on this board.',
    );

    // Switch to deferred reads: collapse & re-expand aborts cleanly and resets loading so retry runs.
    mode = 'defer-then-resolve';
    await live.change(() =>
      buttonWithLabel(live.container, `Collapse jobs for ${first.name}`).click(),
    );
    await live.change(() =>
      buttonWithLabel(live.container, `Expand jobs for ${first.name}`).click(),
    );
    const firstSignal = signals.at(-1)?.signal;
    expect(firstSignal?.aborted).toBe(false);

    // Collapse while pending -> aborts request cleanly.
    await live.change(() =>
      buttonWithLabel(live.container, `Collapse jobs for ${first.name}`).click(),
    );
    expect(firstSignal?.aborted).toBe(true);

    // Re-expand -> starts a fresh read instead of wedging in loading, then switch to second employer aborts it.
    const callsBeforeRetry = signals.length;
    await live.change(() =>
      buttonWithLabel(live.container, `Expand jobs for ${first.name}`).click(),
    );
    expect(signals.length).toBe(callsBeforeRetry + 1);
    const retrySignal = signals.at(-1)?.signal;
    expect(retrySignal?.aborted).toBe(false);

    await live.change(() =>
      buttonWithLabel(live.container, `Expand jobs for ${second.name}`).click(),
    );
    expect(retrySignal?.aborted).toBe(true);
    const secondSignal = signals.at(-1)?.signal;
    expect(secondSignal?.aborted).toBe(false);

    unmounted = true;
    await live.unmount();
    expect(secondSignal?.aborted).toBe(true);
  } finally {
    if (!unmounted) {
      await live.unmount();
    }
  }
});

test('expanding an employer on Page 2 keeps its row and drawer pinned when its fresh read would move it to Page 1', async () => {
  const live = await renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <CompaniesScreen readBoardOpenings={adyenFreshReader} />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: {}, groups: ['org:org-test'] }),
    jobsClient.localChanges,
    jobsClient.contract,
  );
  try {
    await live.change(() => buttonWithText(live.container, 'Next').click());
    expect(live.container.textContent).toContain('Page 2 of ');
    await live.change(() => buttonWithLabel(live.container, 'Expand jobs for Adyen').click());
    expect(live.container.textContent).toContain('Page 2 of ');
    expect(live.container.textContent).toContain('Staff Software Engineer');
    expect(live.container.querySelector('[aria-label="Collapse jobs for Adyen"]')).not.toBeNull();
  } finally {
    await live.unmount();
  }
});
