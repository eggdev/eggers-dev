import { expect, test } from 'bun:test';

import {
  emptyCompanyFilters,
  nextSortState,
  relativeAge,
} from '@features/studio/components/companies-filters';
import {
  companyRowOf,
  filterAndSortCompanyRows,
  lensCountsOf,
} from '@features/studio/components/companies-model';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import type { StudioCompany } from '@repo/jobs/ui/studio-companies';

const now = Date.parse('2026-12-11T18:00:00.000Z');

const baseCompany = (id: string, overrides: Partial<StudioCompany> = {}): StudioCompany => ({
  id,
  name: id,
  domain: `${id}.example`,
  careers: '',
  board: { provider: 'Ashby', url: `https://jobs.ashbyhq.com/${id}` },
  watched: false,
  jobs: [],
  fits: [],
  ...overrides,
});

test('companyRowOf prioritizes live reads over synced summaries and calculates lens counts', () => {
  const alpha = baseCompany('alpha', {
    watched: true,
    metadata: {
      domain: 'alpha.example',
      sizeBand: 'growth',
      employees: 220,
      headquarters: 'New York',
      sector: 'Developer Tools',
      source: 'wikidata',
      year: 2025,
    },
    summary: {
      id: 'ashby:alpha',
      boardUrl: 'https://jobs.ashbyhq.com/alpha',
      totalOpenings: 5,
      sweOpenings: 2,
      newestPostedAt: '2026-12-09T10:00:00.000Z',
      newestSweAt: '2026-12-09T10:00:00.000Z',
      workplaces: ['Hybrid'],
      paySummary: '$170k–$200k',
      checkedAt: '2026-12-09T12:00:00.000Z',
    },
  });
  const beta = baseCompany('beta', {
    board: null,
    metadata: {
      domain: 'beta.example',
      sizeBand: 'enterprise',
      employees: 4500,
      headquarters: 'San Francisco',
      sector: 'Fintech',
      source: 'sec-edgar',
      year: 2025,
    },
    bestFit: {
      id: 'j-fit',
      state: 'rated',
      problem: '',
      score: 9,
      recommendation: 'Apply',
      summary: 'Strong systems fit',
      strengths: [],
      gaps: [],
      grade: 'A',
      stops: [],
      qualifications: [],
      skills: [],
      level: 'match',
      gapTypes: [],
      bankVersion: 'v1',
      requestedAt: '',
      ratedAt: '2026-12-10T10:00:00.000Z',
    },
  });

  const liveReads = new Map<string, BoardOpenings>([
    [
      'https://jobs.ashbyhq.com/alpha',
      {
        checkedAt: '2026-12-11T17:00:00.000Z',
        openings: [
          {
            id: '1',
            title: 'Staff Software Engineer',
            place: 'Remote',
            department: 'Engineering',
            workplace: 'Remote',
            postedAt: '2026-12-11T15:00:00.000Z',
            pay: '$210k–$240k',
            url: 'https://jobs.ashbyhq.com/alpha/1',
          },
          {
            id: '2',
            title: 'Sales Representative',
            place: 'New York',
            department: 'Sales',
            workplace: 'Hybrid',
            postedAt: '2026-12-11T16:00:00.000Z',
            url: 'https://jobs.ashbyhq.com/alpha/2',
          },
        ],
      },
    ],
  ]);

  const alphaRow = companyRowOf(alpha, liveReads, now);
  const betaRow = companyRowOf(beta, liveReads, now);
  expect(alphaRow).toMatchObject({
    totalOpenings: 2,
    sweOpenings: 1,
    newestSweAt: '2026-12-11T15:00:00.000Z',
    paySummary: '$210k–$240k',
    workplaces: ['Remote', 'Hybrid'],
  });
  expect(lensCountsOf([alphaRow, betaRow], now)).toEqual({
    all: 2,
    fresh: 1,
    'high-fit': 1,
    watching: 1,
    live: 1,
  });

  expect(
    filterAndSortCompanyRows(
      [alphaRow, betaRow],
      {
        ...emptyCompanyFilters,
        size: 'growth',
        workplace: 'Remote',
        softwareOnly: true,
        posted: '24h',
      },
      now,
    ).map((row) => row.company.id),
  ).toEqual(['alpha']);
});

test('nextSortState toggles direction cleanly and relativeAge stays deterministic', () => {
  expect(nextSortState('activity', 'desc', 'company')).toEqual({
    sortBy: 'company',
    sortDir: 'asc',
  });
  expect(nextSortState('company', 'asc', 'company')).toEqual({
    sortBy: 'company',
    sortDir: 'desc',
  });
  expect(relativeAge('2026-12-11T17:45:00.000Z', now)).toBe('15m ago');
  expect(relativeAge('2026-12-11T15:00:00.000Z', now)).toBe('3h ago');
  expect(relativeAge('2026-12-08T18:00:00.000Z', now)).toBe('3d ago');
  expect(relativeAge('2026-11-15T18:00:00.000Z', now)).toBe('Nov 15');
  expect(relativeAge('', now)).toBe('—');
});

test('Fresh SWE excludes non-SWE-only boards and stale SWE roles, High Fit excludes unrated or low-rated jobs, and newer synced summaries win', () => {
  const nonSweFresh = companyRowOf(
    baseCompany('sales-only', {
      summary: {
        id: 'ashby:sales-only',
        boardUrl: 'https://jobs.ashbyhq.com/sales-only',
        totalOpenings: 1,
        sweOpenings: 0,
        newestPostedAt: '2026-12-10T18:00:00.000Z',
        newestSweAt: '',
        workplaces: ['Remote'],
        paySummary: '',
        checkedAt: '2026-12-11T12:00:00.000Z',
      },
    }),
    new Map(),
    now,
  );
  const staleSwe = companyRowOf(
    baseCompany('stale-swe', {
      summary: {
        id: 'ashby:stale-swe',
        boardUrl: 'https://jobs.ashbyhq.com/stale-swe',
        totalOpenings: 1,
        sweOpenings: 1,
        newestPostedAt: '2025-01-10T18:00:00.000Z',
        newestSweAt: '2025-01-10T18:00:00.000Z',
        workplaces: ['Remote'],
        paySummary: '',
        checkedAt: '2026-12-11T12:00:00.000Z',
      },
    }),
    new Map(),
    now,
  );
  const savedUnrated = companyRowOf(
    baseCompany('saved-unrated', {
      jobs: [
        {
          id: 'j-unrated',
          company: 'saved-unrated',
          title: 'Account Executive',
          place: 'Remote',
          posting: '',
          url: 'https://jobs.ashbyhq.com/saved-unrated/1',
          source: 'typed',
          foundBy: '',
          postingKey: '',
          companyId: '',
          stage: 'Saved',
          listed: true,
          readState: 'done',
          readProblem: '',
          foundAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
          postedAt: '2026-12-10T00:00:00.000Z',
          closesAt: '',
          workplace: 'Remote',
          employment: 'Full-time',
          department: 'Sales',
          pay: '',
          history: [{ stage: 'Saved', at: '2026-12-10T00:00:00.000Z' }],
          appliedAt: '',
          appliedVia: '',
          followUpAt: '',
          notes: '',
        },
      ],
    }),
    new Map(),
    now,
  );
  const lowFitSaved = companyRowOf(
    baseCompany('low-fit', {
      bestFit: {
        id: 'j-low',
        state: 'rated',
        problem: '',
        score: 2,
        recommendation: 'Skip',
        summary: 'Weak fit',
        strengths: [],
        gaps: [],
        grade: 'D',
        stops: [],
        qualifications: [],
        skills: [],
        level: 'under',
        gapTypes: [],
        bankVersion: 'v1',
        requestedAt: '',
        ratedAt: '2026-12-10T10:00:00.000Z',
      },
      jobs: savedUnrated.company.jobs.map((job) => ({ ...job, id: 'j-low', company: 'low-fit' })),
    }),
    new Map(),
    now,
  );

  expect(nonSweFresh.newestSweAt).toBe('');
  expect(lensCountsOf([nonSweFresh, staleSwe, savedUnrated, lowFitSaved], now)).toMatchObject({
    fresh: 0,
    'high-fit': 0,
  });

  // A newer synced summary showing 0 openings overrides an older cached live read.
  const syncedZero = baseCompany('cleared', {
    summary: {
      id: 'ashby:cleared',
      boardUrl: 'https://jobs.ashbyhq.com/cleared',
      totalOpenings: 0,
      sweOpenings: 0,
      newestPostedAt: '',
      newestSweAt: '',
      workplaces: [],
      paySummary: '',
      checkedAt: '2026-12-11T17:00:00.000Z',
    },
  });
  const olderLive = new Map<string, BoardOpenings>([
    [
      'https://jobs.ashbyhq.com/cleared',
      {
        checkedAt: '2026-12-01T12:00:00.000Z',
        openings: [
          {
            id: 'old-1',
            title: 'Senior Software Engineer',
            place: 'Remote',
            department: 'Engineering',
            workplace: 'Remote',
            postedAt: '2026-12-01T10:00:00.000Z',
            url: 'https://jobs.ashbyhq.com/cleared/old-1',
          },
        ],
      },
    ],
  ]);
  const clearedRow = companyRowOf(syncedZero, olderLive, now);
  expect(clearedRow).toMatchObject({
    totalOpenings: 0,
    sweOpenings: 0,
    newestPostedAt: '',
    newestSweAt: '',
  });

  // General Freshness with Software roles only off uses newestPostedAt; toggling it on uses newestSweAt.
  const mixedRecency = companyRowOf(
    baseCompany('mixed-recency', {
      summary: {
        id: 'ashby:mixed-recency',
        boardUrl: 'https://jobs.ashbyhq.com/mixed-recency',
        totalOpenings: 2,
        sweOpenings: 1,
        newestPostedAt: '2026-12-11T17:00:00.000Z',
        newestSweAt: '2025-01-10T18:00:00.000Z',
        workplaces: ['Remote'],
        paySummary: '',
        checkedAt: '2026-12-11T17:30:00.000Z',
      },
    }),
    new Map(),
    now,
  );
  expect(
    filterAndSortCompanyRows(
      [mixedRecency],
      { ...emptyCompanyFilters, posted: '24h', softwareOnly: false },
      now,
    ).map((row) => row.company.id),
  ).toEqual(['mixed-recency']);
  expect(
    filterAndSortCompanyRows(
      [mixedRecency],
      { ...emptyCompanyFilters, posted: '24h', softwareOnly: true },
      now,
    ),
  ).toEqual([]);
});
