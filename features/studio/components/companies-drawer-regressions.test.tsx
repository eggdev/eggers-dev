import { expect, test } from 'bun:test';

import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { CompaniesScreen } from '@features/studio/screens/companies-screen';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import type {
  BoardOpeningSearchResult,
  BoardSearchQuery,
  IndexedOpening,
} from '@repo/jobs/contract/board-search';
import { jobsClient } from '@repo/jobs/runtime/client';
import { companyDirectory } from '@repo/jobs/ui/company-directory';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';
import { act } from 'react';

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
  const promise = new Promise<T>((_resolve) => {
    resolve = _resolve;
  });
  return { promise, resolve };
}

const settle = (ms = 20) =>
  act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(() => {
          resolve();
        }, ms);
      }),
  );

function findButton(container: HTMLElement, target: string): HTMLElement {
  const found = container.querySelector(`[role="button"][aria-label="${target}"]`);
  if (!(found instanceof HTMLElement)) {
    throw new TypeError(`No button ${target}`);
  }
  return found;
}

function adyenBoard() {
  const target = companyDirectory.find((c) => c.status === 'board' && c.name === 'Adyen');
  if (target?.status !== 'board') {
    throw new Error('Expected Adyen in directory.');
  }
  return { name: target.name, boardUrl: `https://job-boards.greenhouse.io/${target.board}` };
}

function opening(
  boardUrl: string,
  companyName: string,
  id: string,
  title: string,
  postedAt: string,
  opts: { readonly url?: string; readonly uniqueName?: boolean; readonly uniqueUrl?: boolean } = {},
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
    url: opts.url ?? `${boardUrl}/jobs/${id}`,
    isSoftware: true,
    checkedAt: '2026-12-11T12:00:00.000Z',
    uniqueName: opts.uniqueName ?? true,
    uniqueUrl: opts.uniqueUrl ?? true,
  };
}

function adyenSummary(boardUrl: string, totalOpenings: number, newestPostedAt: string) {
  return {
    id: 'greenhouse:adyen',
    boardUrl,
    totalOpenings,
    sweOpenings: totalOpenings,
    newestPostedAt,
    newestSweAt: newestPostedAt,
    workplaces: ['Remote'],
    paySummary: '$240k',
    checkedAt: '2026-12-11T12:00:00.000Z',
  };
}

function boardIndexRow(
  indexedBoards: number,
  totalOpenings: number,
  sweOpenings: number,
  lastRunAt: string,
) {
  return {
    id: 'directory',
    running: true,
    indexedBoards,
    totalBoards: 742,
    totalOpenings,
    sweOpenings,
    lastRunAt,
    cycleStartedAt: '2026-12-11T12:00:00.000Z',
    cycleFinishedAt: '',
    problem: '',
  };
}

test('useBoardLoader loads 10,001-opening indexed boards across 21 pages without falling back to failed live ATS reads', async () => {
  const { name, boardUrl } = adyenBoard();
  let liveReads = 0;
  const pagesRequested: Array<number> = [];
  const totalCount = 10_001;
  const firstPages = Array.from({ length: 20 }, (_, page) =>
    Array.from({ length: 500 }, (__, idx) => {
      const id = String(page * 500 + idx).padStart(5, '0');
      return opening(boardUrl, name, `r-${id}`, `Indexed Engineer ${id}`, '2026-12-01T10:00:00Z');
    }),
  );
  const tailPage = [
    opening(boardUrl, name, 'r-10001', 'Role 10001 Latest', '2026-12-11T17:00:00.000Z'),
  ];

  const openingsSearcher = (query: BoardSearchQuery): Promise<BoardOpeningSearchResult> => {
    const requestedPage = query.page ?? 0;
    pagesRequested.push(requestedPage);
    return Promise.resolve({
      total: totalCount,
      totalBoards: 1,
      indexedBoards: 1,
      indexedOpenings: totalCount,
      indexedSweOpenings: totalCount,
      page: requestedPage,
      pageSize: 500,
      openings: firstPages[requestedPage] ?? tailPage,
    });
  };
  const failingLiveReader = (): Promise<BoardOpenings> => {
    liveReads += 1;
    return Promise.reject(new Error('ATS offline'));
  };

  const live = await renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <CompaniesScreen
          readBoardOpenings={failingLiveReader}
          searchBoardOpenings={openingsSearcher}
        />
      </StudioRouterProvider>
    ),
    poolState({
      lastSyncId: 1,
      tables: { BoardSummary: [adyenSummary(boardUrl, totalCount, '2026-12-11T17:00:00.000Z')] },
      groups: ['org:org-test'],
    }),
    jobsClient.localChanges,
    jobsClient.contract,
  );
  try {
    await live.change(() => findButton(live.container, `Expand jobs for ${name}`).click());
    await settle(60);
    expect(liveReads).toBe(0);
    expect(pagesRequested).toEqual(Array.from({ length: 21 }, (_, i) => i));
    expect(live.container.textContent).toContain('Role 10001 Latest');
    expect(live.container.textContent).toContain('10001 total on Greenhouse');
  } finally {
    await live.unmount();
  }
});

test('rendered drawer honors server uniqueName and uniqueUrl flags so ambiguous manual Studio jobs are never linked', async () => {
  const { name, boardUrl } = adyenBoard();
  const baseJob = {
    company: name,
    place: 'Remote',
    posting: '',
    source: 'typed' as const,
    foundBy: '',
    postingKey: '',
    companyId: '',
    stage: 'Found' as const,
    listed: true,
    readState: 'done' as const,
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
  const openings: Array<IndexedOpening> = [
    opening(boardUrl, name, 'open-name', 'Software Engineer', '2026-12-11T10:00:00Z', {
      uniqueName: false,
      uniqueUrl: true,
    }),
    opening(boardUrl, name, 'open-url', 'Platform Engineer', '2026-12-11T11:00:00Z', {
      url: 'https://shared.example/apply',
      uniqueName: true,
      uniqueUrl: false,
    }),
    opening(boardUrl, name, 'open-unique', 'Principal Engineer', '2026-12-11T12:00:00Z'),
  ];
  const searcher = (): Promise<BoardOpeningSearchResult> =>
    Promise.resolve({
      total: openings.length,
      totalBoards: 1,
      indexedBoards: 1,
      indexedOpenings: openings.length,
      indexedSweOpenings: openings.length,
      page: 0,
      pageSize: 500,
      openings,
    });

  const live = await renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <CompaniesScreen searchBoardOpenings={searcher} />
      </StudioRouterProvider>
    ),
    poolState({
      lastSyncId: 1,
      tables: {
        BoardSummary: [adyenSummary(boardUrl, openings.length, '2026-12-11T12:00:00Z')],
        Job: [
          { ...baseJob, id: 'manual-1', title: 'Software Engineer', url: '' },
          {
            ...baseJob,
            id: 'manual-url',
            title: 'Other Role',
            url: 'https://shared.example/apply',
          },
          { ...baseJob, id: 'manual-unique', title: 'Principal Engineer', url: '' },
        ],
      },
      groups: ['org:org-test'],
    }),
    jobsClient.localChanges,
    jobsClient.contract,
  );
  try {
    await live.change(() => findButton(live.container, `Expand jobs for ${name}`).click());
    await settle();
    expect(live.container.querySelector('a[href="/studio/jobs/manual-1"]')).toBeNull();
    expect(live.container.querySelector('a[href="/studio/jobs/manual-url"]')).toBeNull();
    expect(live.container.querySelector('a[href="/studio/jobs/manual-unique"]')).not.toBeNull();
    expect(findButton(live.container, 'Add to Jobs, Software Engineer')).toBeDefined();
    expect(findButton(live.container, 'Add to Jobs, Platform Engineer')).toBeDefined();
  } finally {
    await live.unmount();
  }
});

test('CompaniesIndexBar reconciles stale zero BoardIndex with fresh searchTotals, then follows newer BoardIndex deltas', async () => {
  const { name, boardUrl } = adyenBoard();
  let searchCall = 0;
  const secondSearch = deferred<BoardOpeningSearchResult>();
  const initialResult: BoardOpeningSearchResult = {
    total: 1,
    totalBoards: 39,
    indexedBoards: 39,
    indexedOpenings: 39,
    indexedSweOpenings: 20,
    page: 0,
    pageSize: 25,
    openings: [opening(boardUrl, name, 'idx-1', 'Staff Systems Engineer', '2026-12-11T10:00:00Z')],
  };
  const searcher = (): Promise<BoardOpeningSearchResult> => {
    searchCall += 1;
    return searchCall === 1 ? Promise.resolve(initialResult) : secondSearch.promise;
  };

  const live = await renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <CompaniesScreen initialView="jobs" searchBoardOpenings={searcher} />
      </StudioRouterProvider>
    ),
    poolState({
      lastSyncId: 1,
      tables: { BoardIndex: [boardIndexRow(0, 0, 0, '')] },
      groups: ['org:org-test'],
    }),
    jobsClient.localChanges,
    jobsClient.contract,
  );
  try {
    await settle();
    expect(live.container.textContent).toContain('Indexing… 39 / ');
    expect(live.container.textContent).toContain('39 roles (20 SWE)');

    await live.change(() => {
      live.pool.applyDeltas([
        {
          syncId: 2,
          transactionId: null,
          changes: [
            {
              model: 'BoardIndex',
              id: 'directory',
              action: 'upsert',
              groups: ['org:org-test'],
              data: boardIndexRow(40, 35, 18, '2026-12-11T12:05:00.000Z'),
            },
          ],
        },
      ]);
    });
    await settle();
    expect(live.container.textContent).toContain('Indexing… 40 / ');
    expect(live.container.textContent).toContain('35 roles (18 SWE)');

    secondSearch.resolve({
      ...initialResult,
      indexedBoards: 40,
      indexedOpenings: 35,
      indexedSweOpenings: 18,
    });
    await settle();
  } finally {
    await live.unmount();
  }
});
