import { expect, test } from 'bun:test';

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
} from '@repo/jobs/contract/board-search';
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });
  return { promise, resolve, reject };
}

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

function navItemWithLabel(container: HTMLElement, navName: string, label: string): HTMLElement {
  const nav = container.querySelector(`[role="navigation"][aria-label="${navName}"]`);
  const found = nav
    ? [...nav.querySelectorAll('[role="button"]')].find((element) =>
        element.textContent?.startsWith(label),
      )
    : undefined;
  if (!(found instanceof HTMLElement)) {
    throw new TypeError(`No nav item ${label} in ${navName}`);
  }
  return found;
}

function makeCompany(id: string): StudioCompany {
  return {
    id,
    name: id,
    domain: `${id}.example`,
    careers: '',
    board: { provider: 'Ashby', url: `https://jobs.ashbyhq.com/${id}` },
    watched: false,
    jobs: [],
    fits: [],
    summary: {
      id: `ashby:${id}`,
      boardUrl: `https://jobs.ashbyhq.com/${id}`,
      totalOpenings: 3,
      sweOpenings: 2,
      newestPostedAt: '2026-12-11T15:00:00.000Z',
      newestSweAt: '2026-12-11T15:00:00.000Z',
      workplaces: ['Remote'],
      paySummary: '$220k',
      checkedAt: '2026-12-11T17:30:00.000Z',
    },
  };
}

function findButton(container: HTMLElement, target: string, matchLabel = true): HTMLElement {
  const found = matchLabel
    ? container.querySelector(`[role="button"][aria-label="${target}"]`)
    : [...container.querySelectorAll('[role="button"]')].find(
        (element) => element.textContent?.trim() === target,
      );
  if (!(found instanceof HTMLElement)) {
    throw new TypeError(`No button ${target}`);
  }
  return found;
}

function switchByLabel(container: HTMLElement, label: string): HTMLElement {
  const matched = [...container.querySelectorAll('label')].find(
    (item) => item.textContent?.trim() === label,
  );
  const forId = matched?.getAttribute('for');
  const control = forId
    ? [...container.querySelectorAll('button[role="switch"]')].find((btn) => btn.id === forId)
    : undefined;
  if (!(control instanceof HTMLElement)) {
    throw new TypeError(`Missing switch ${label}`);
  }
  return control;
}

test('filterAndSortCompanyRows uses server-backed conjunction on indexed boards for Fresh SWE + Remote + pay', () => {
  const remoteSales = companyRowOf(makeCompany('remote-sales'), new Map(), now);
  const matchedCo = companyRowOf(makeCompany('matched-co'), new Map(), now);
  const companySearch: BoardCompanySearchResult = {
    indexedBoards: 2,
    indexedOpenings: 6,
    indexedSweOpenings: 4,
    totalMatchingOpenings: 1,
    indexedBoardIds: ['ashby:remote-sales', 'ashby:matched-co'],
    matches: [
      {
        boardId: 'ashby:matched-co',
        boardUrl: 'https://jobs.ashbyhq.com/matched-co',
        matchingCount: 1,
        matchingSweCount: 1,
        newestMatchAt: '2026-12-11T15:00:00.000Z',
        workplaces: ['Remote'],
        paySummary: '$220k',
        sampleOpenings: [
          {
            id: 'k8s',
            title: 'Kubernetes Platform Engineer',
            place: 'Remote',
            workplace: 'Remote',
            postedAt: '2026-12-11T15:00:00.000Z',
            pay: '$220k',
            url: 'https://jobs.ashbyhq.com/matched-co/k8s',
            isSoftware: true,
          },
        ],
      },
    ],
  };

  const res = filterAndSortCompanyRows(
    [remoteSales, matchedCo],
    {
      ...emptyCompanyFilters,
      lens: 'fresh',
      workplace: 'Remote',
      hasPay: true,
      query: 'kubernetes',
    },
    now,
    companySearch,
  );
  expect(res.map((r) => r.company.id)).toEqual(['matched-co']);
  expect(res[0]?.matchingOpenings).toBe(1);
  expect(res[0]?.sampleOpenings?.map((s) => s.title)).toEqual(['Kubernetes Platform Engineer']);
});

function makeSampleOpening(boardUrl: string, companyName: string) {
  return {
    boardId: 'greenhouse:adyen',
    boardUrl,
    companyName,
    id: 'idx-1',
    title: 'Staff Kubernetes Engineer',
    department: 'Engineering',
    place: 'Remote',
    workplace: 'Remote',
    postedAt: '2026-12-11T10:00:00.000Z',
    pay: '$240k',
    url: `${boardUrl}/jobs/idx-1`,
    isSoftware: true,
    checkedAt: '2026-12-11T12:00:00.000Z',
  };
}

function makeCompaniesResult(
  sample: ReturnType<typeof makeSampleOpening>,
): BoardCompanySearchResult {
  const { id, title, place, workplace, postedAt, pay, url, isSoftware, boardUrl } = sample;
  return {
    indexedBoards: 1,
    indexedOpenings: 1,
    indexedSweOpenings: 1,
    totalMatchingOpenings: 1,
    indexedBoardIds: ['greenhouse:adyen'],
    matches: [
      {
        boardId: 'greenhouse:adyen',
        boardUrl,
        matchingCount: 1,
        matchingSweCount: 1,
        newestMatchAt: postedAt,
        workplaces: ['Remote'],
        paySummary: pay,
        sampleOpenings: [{ id, title, place, workplace, postedAt, pay, url, isSoftware }],
      },
    ],
  };
}

test('CompaniesScreen switches to Available jobs, adds indexed openings to Jobs, guards stale dataKey, and serves indexed drawer reads', async () => {
  const target = companyDirectory.find((c) => c.status === 'board' && c.name === 'Adyen');
  if (target?.status !== 'board') {
    throw new Error('Expected Adyen in directory.');
  }
  const boardUrl = `https://job-boards.greenhouse.io/${target.board}`;
  let liveReads = 0;
  let openingSearchCalls = 0;
  const deferredSearch = deferred<BoardCompanySearchResult>();
  const sampleOpening = makeSampleOpening(boardUrl, target.name);

  const openingsSearcher = (query: BoardSearchQuery): Promise<BoardOpeningSearchResult> => {
    openingSearchCalls++;
    return Promise.resolve({
      total: 1,
      totalBoards: 1,
      indexedBoards: 1,
      indexedOpenings: 1,
      indexedSweOpenings: 1,
      page: 0,
      pageSize: query.boardId ? 500 : 25,
      openings: [sampleOpening],
    });
  };

  const companiesSearcher = (query: BoardSearchQuery): Promise<BoardCompanySearchResult> =>
    query.hasPay ? deferredSearch.promise : Promise.resolve(makeCompaniesResult(sampleOpening));

  const liveReader = (): Promise<BoardOpenings> => {
    liveReads++;
    return Promise.resolve({
      checkedAt: '2026-12-12T10:00:00.000Z',
      openings: [
        {
          id: 'live-2',
          title: 'Principal Systems Engineer',
          place: 'Remote',
          department: 'Engineering',
          workplace: 'Remote',
          postedAt: '2026-12-12T09:00:00.000Z',
          url: `${boardUrl}/jobs/live-2`,
        },
      ],
    });
  };

  const live = await renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <CompaniesScreen
          readBoardOpenings={liveReader}
          searchBoardOpenings={openingsSearcher}
          searchBoardCompanies={companiesSearcher}
        />
      </StudioRouterProvider>
    ),
    poolState({
      lastSyncId: 1,
      tables: {
        BoardSummary: [
          {
            id: 'greenhouse:adyen',
            boardUrl,
            totalOpenings: 1,
            sweOpenings: 1,
            newestPostedAt: sampleOpening.postedAt,
            newestSweAt: sampleOpening.postedAt,
            workplaces: ['Remote'],
            paySummary: sampleOpening.pay,
            checkedAt: sampleOpening.checkedAt,
          },
        ],
      },
      groups: ['org:org-test'],
    }),
    jobsClient.localChanges,
    jobsClient.contract,
  );

  try {
    await live.change(() => findButton(live.container, 'Index live boards', false).click());
    expect(live.container.textContent).toContain('Indexing…');

    await live.change(() => switchByLabel(live.container, 'Software roles only').click());
    await settle();
    expect(live.container.textContent).toContain('1 matching');
    expect(live.container.textContent).toContain('Staff Kubernetes Engineer');

    // Toggling Has pay listed while its search is pending must not leak the previous match preview.
    const paySwitch = switchByLabel(live.container, 'Has pay listed');
    await live.change(() => paySwitch.click());
    await settle();
    expect(live.container.textContent).not.toContain('Staff Kubernetes Engineer');
    deferredSearch.resolve({
      indexedBoards: 1,
      indexedOpenings: 1,
      indexedSweOpenings: 1,
      totalMatchingOpenings: 0,
      indexedBoardIds: ['greenhouse:adyen'],
      matches: [],
    });
    await settle();
    await live.change(() => paySwitch.click());
    await settle();
    expect(live.container.textContent).toContain('Staff Kubernetes Engineer');

    await live.change(() => findButton(live.container, `Expand jobs for ${target.name}`).click());
    await settle();
    expect(liveReads).toBe(0);
    expect(openingSearchCalls).toBeGreaterThanOrEqual(1);
    expect(live.container.textContent).toContain('Staff Kubernetes Engineer');

    await live.change(() => findButton(live.container, `Refresh roles for ${target.name}`).click());
    await settle();
    expect(liveReads).toBe(1);
    expect(live.container.textContent).toContain('Principal Systems Engineer');

    await live.change(() =>
      navItemWithLabel(live.container, 'Discovery view', 'Available jobs').click(),
    );
    await settle();
    expect(live.container.textContent).toContain('Staff Kubernetes Engineer');
    await live.change(() =>
      findButton(
        live.container,
        `Add to Jobs, Staff Kubernetes Engineer at ${target.name}`,
      ).click(),
    );
    expect(live.container.textContent).toContain('Found');
  } finally {
    await live.unmount();
  }
});
