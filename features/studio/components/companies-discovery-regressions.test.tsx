import { expect, test } from 'bun:test';

import { resolveAvailableJobRows } from '@features/studio/components/available-jobs-row';
import { emptyCompanyFilters } from '@features/studio/components/companies-filters';
import {
  companyRowOf,
  filterAndSortCompanyRows,
} from '@features/studio/components/companies-model';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { CompaniesScreen } from '@features/studio/screens/companies-screen';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import type {
  BoardCompanySearchResult,
  BoardOpeningSearchResult,
  BoardSearchQuery,
  IndexedOpening,
} from '@repo/jobs/contract/board-search';
import type { Job } from '@repo/jobs/contract/jobs';
import { jobsClient } from '@repo/jobs/runtime/client';
import { companyDirectory } from '@repo/jobs/ui/company-directory';
import type { StudioCompany } from '@repo/jobs/ui/studio-companies';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';
import { act } from 'react';

const now = Date.parse('2026-12-11T18:00:00.000Z');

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

function tick(ms = 20): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve();
    }, ms);
  });
}

function settle(ms = 20): Promise<void> {
  return act(() => tick(ms));
}

function findButton(container: HTMLElement, target: string): HTMLElement {
  const found = container.querySelector(`[role="button"][aria-label="${target}"]`);
  if (!(found instanceof HTMLElement)) {
    throw new TypeError(`No button ${target}`);
  }
  return found;
}

function makeIndexedOpening(
  boardUrl: string,
  companyName: string,
  id: string,
  title: string,
  postedAt: string,
  options: { readonly checkedAt?: string; readonly uniqueName?: boolean } = {},
): IndexedOpening {
  return {
    boardId: 'greenhouse:adyen',
    boardUrl,
    companyName,
    id,
    title,
    department: 'Engineering',
    place: 'Remote',
    workplace: 'Remote',
    postedAt,
    pay: '$240k',
    url: `${boardUrl}/jobs/${id}`,
    isSoftware: true,
    checkedAt: options.checkedAt ?? '2026-12-11T12:00:00.000Z',
    uniqueName: options.uniqueName ?? true,
    uniqueUrl: true,
  };
}

function adyenSummary(
  boardUrl: string,
  totalOpenings: number,
  newestPostedAt: string,
  checkedAt = '2026-12-11T12:00:00.000Z',
) {
  return {
    id: 'greenhouse:adyen',
    boardUrl,
    totalOpenings,
    sweOpenings: totalOpenings,
    newestPostedAt,
    newestSweAt: newestPostedAt,
    workplaces: ['Remote'],
    paySummary: '$240k',
    checkedAt,
  };
}

test('useBoardLoader paginates >500-opening indexed boards without dropping rows or shrinking counts', async () => {
  const target = companyDirectory.find((c) => c.status === 'board' && c.name === 'Adyen');
  if (target?.status !== 'board') {
    throw new Error('Expected Adyen in directory.');
  }
  const boardUrl = `https://job-boards.greenhouse.io/${target.board}`;
  let liveReads = 0;
  const pagesRequested: Array<number> = [];

  const all501: Array<IndexedOpening> = [
    makeIndexedOpening(
      boardUrl,
      target.name,
      'r-501',
      'Role 501 Latest',
      '2026-12-11T17:00:00.000Z',
    ),
    ...Array.from({ length: 500 }, (_, i) =>
      makeIndexedOpening(
        boardUrl,
        target.name,
        `r-${String(i).padStart(3, '0')}`,
        `Indexed Engineer ${String(i).padStart(3, '0')}`,
        '2026-12-01T10:00:00.000Z',
      ),
    ),
  ];
  // Put Role 501 on page 1 (after the first 500 rows) so pagination is strictly required to find it.
  const page0Rows = all501.slice(1, 501);
  const page1Rows = all501.slice(0, 1);

  const openingsSearcher = (query: BoardSearchQuery): Promise<BoardOpeningSearchResult> => {
    const requestedPage = query.page ?? 0;
    pagesRequested.push(requestedPage);
    return Promise.resolve({
      total: 501,
      totalBoards: 1,
      indexedBoards: 1,
      indexedOpenings: 501,
      indexedSweOpenings: 501,
      page: requestedPage,
      pageSize: 500,
      openings: requestedPage === 0 ? page0Rows : page1Rows,
    });
  };

  const liveReader = (): Promise<BoardOpenings> => {
    liveReads += 1;
    return Promise.resolve({ checkedAt: '2026-12-12T10:00:00.000Z', openings: [] });
  };

  const live = await renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <CompaniesScreen readBoardOpenings={liveReader} searchBoardOpenings={openingsSearcher} />
      </StudioRouterProvider>
    ),
    poolState({
      lastSyncId: 1,
      tables: { BoardSummary: [adyenSummary(boardUrl, 501, '2026-12-11T17:00:00.000Z')] },
      groups: ['org:org-test'],
    }),
    jobsClient.localChanges,
    jobsClient.contract,
  );

  try {
    await live.change(() => findButton(live.container, `Expand jobs for ${target.name}`).click());
    await settle();
    expect(liveReads).toBe(0);
    expect(pagesRequested).toEqual([0, 1]);
    expect(live.container.textContent).toContain('Role 501 Latest');
    expect(live.container.textContent).toContain('501');
  } finally {
    await live.unmount();
  }
});

test('resolveAvailableJobRows refuses cross-page manual name matches when server marks duplicate titles non-unique', () => {
  const boardUrl = 'https://job-boards.greenhouse.io/adyen';
  const manualJob: Job = {
    id: 'manual-1',
    company: 'Adyen',
    title: 'Software Engineer',
    place: 'Remote',
    url: '',
    posting: '',
    source: 'typed',
    foundBy: '',
    postingKey: '',
    companyId: '',
    stage: 'Found',
    listed: true,
    readState: 'done',
    readProblem: '',
    postedAt: '',
    closesAt: '',
    workplace: '',
    employment: '',
    department: '',
    pay: '',
    foundAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
  };
  const checkedAt = '2026-12-11T12:00:00Z';
  const page0 = resolveAvailableJobRows(
    [
      makeIndexedOpening(boardUrl, 'Adyen', 'p-1', 'Software Engineer', '2026-12-11T10:00:00Z', {
        checkedAt,
        uniqueName: false,
      }),
    ],
    [manualJob],
  );
  const page1 = resolveAvailableJobRows(
    [
      makeIndexedOpening(boardUrl, 'Adyen', 'p-2', 'Software Engineer', '2026-12-10T10:00:00Z', {
        checkedAt,
        uniqueName: false,
      }),
    ],
    [manualJob],
  );
  const uniqueMatch = resolveAvailableJobRows(
    [
      makeIndexedOpening(boardUrl, 'Adyen', 'p-3', 'Software Engineer', '2026-12-10T10:00:00Z', {
        checkedAt,
        uniqueName: true,
      }),
    ],
    [manualJob],
  );

  expect(page0[0]?.studioJobId).toBeUndefined();
  expect(page0[0]?.matchByName).toBe(false);
  expect(page1[0]?.studioJobId).toBeUndefined();
  expect(page1[0]?.matchByName).toBe(false);
  expect(uniqueMatch[0]?.studioJobId).toBe('manual-1');
  expect(uniqueMatch[0]?.matchByName).toBe(true);
});

test('Available jobs view refreshes automatically on same-count BoardSummary checkedAt updates', async () => {
  const target = companyDirectory.find((c) => c.status === 'board' && c.name === 'Adyen');
  if (target?.status !== 'board') {
    throw new Error('Expected Adyen in directory.');
  }
  const boardUrl = `https://job-boards.greenhouse.io/${target.board}`;
  let searchCount = 0;

  const openingsSearcher = (): Promise<BoardOpeningSearchResult> => {
    searchCount += 1;
    const isUpdated = searchCount >= 2;
    return Promise.resolve({
      total: 1,
      totalBoards: 1,
      indexedBoards: 1,
      indexedOpenings: 1,
      indexedSweOpenings: 1,
      page: 0,
      pageSize: 25,
      openings: [
        makeIndexedOpening(
          boardUrl,
          target.name,
          isUpdated ? 'new-role' : 'old-role',
          isUpdated ? 'Replaced Staff Engineer' : 'Initial Backend Engineer',
          '2026-12-11T10:00:00.000Z',
          { checkedAt: isUpdated ? '2026-12-11T13:00:00.000Z' : '2026-12-11T12:00:00.000Z' },
        ),
      ],
    });
  };

  const live = await renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <CompaniesScreen initialView="jobs" searchBoardOpenings={openingsSearcher} />
      </StudioRouterProvider>
    ),
    poolState({
      lastSyncId: 1,
      tables: { BoardSummary: [adyenSummary(boardUrl, 1, '2026-12-11T10:00:00.000Z')] },
      groups: ['org:org-test'],
    }),
    jobsClient.localChanges,
    jobsClient.contract,
  );

  try {
    await settle();
    expect(live.container.textContent).toContain('Initial Backend Engineer');

    // Simulate a background pull replacing the opening with identical counts and a newer checkedAt.
    await live.change(() => {
      live.pool.applyDeltas([
        {
          syncId: 2,
          transactionId: null,
          changes: [
            {
              model: 'BoardSummary',
              id: 'greenhouse:adyen',
              action: 'upsert',
              groups: ['org:org-test'],
              data: adyenSummary(
                boardUrl,
                1,
                '2026-12-11T10:00:00.000Z',
                '2026-12-11T13:00:00.000Z',
              ),
            },
          ],
        },
      ]);
    });
    await settle();
    expect(searchCount).toBe(2);
    expect(live.container.textContent).toContain('Replaced Staff Engineer');
  } finally {
    await live.unmount();
  }
});

test('filterAndSortCompanyRows lets indexed server match qualify Fresh SWE even when summary newestSweAt is future-dated', () => {
  const company: StudioCompany = {
    id: 'future-co',
    name: 'FutureCo',
    domain: 'future.example',
    careers: '',
    board: { provider: 'Ashby', url: 'https://jobs.ashbyhq.com/future-co' },
    watched: false,
    jobs: [],
    fits: [],
    summary: {
      id: 'ashby:future-co',
      boardUrl: 'https://jobs.ashbyhq.com/future-co',
      totalOpenings: 2,
      sweOpenings: 2,
      newestPostedAt: '2026-12-12T18:00:00.000Z',
      newestSweAt: '2026-12-12T18:00:00.000Z',
      workplaces: ['Remote'],
      paySummary: '$220k',
      checkedAt: '2026-12-11T17:30:00.000Z',
    },
  };
  const companySearch: BoardCompanySearchResult = {
    indexedBoards: 1,
    indexedOpenings: 2,
    indexedSweOpenings: 2,
    totalMatchingOpenings: 1,
    indexedBoardIds: ['ashby:future-co'],
    matches: [
      {
        boardId: 'ashby:future-co',
        boardUrl: 'https://jobs.ashbyhq.com/future-co',
        matchingCount: 1,
        matchingSweCount: 1,
        newestMatchAt: '2026-12-10T18:00:00.000Z',
        workplaces: ['Remote'],
        paySummary: '$220k',
        sampleOpenings: [
          {
            id: 'yest-1',
            title: 'Senior Backend Engineer',
            place: 'Remote',
            workplace: 'Remote',
            postedAt: '2026-12-10T18:00:00.000Z',
            pay: '$220k',
            url: 'https://jobs.ashbyhq.com/future-co/yest-1',
            isSoftware: true,
          },
        ],
      },
    ],
  };

  const res = filterAndSortCompanyRows(
    [companyRowOf(company, new Map(), now)],
    { ...emptyCompanyFilters, lens: 'fresh' },
    now,
    companySearch,
  );
  expect(res.map((r) => r.company.id)).toEqual(['future-co']);
  expect(res[0]?.matchingOpenings).toBe(1);
});
