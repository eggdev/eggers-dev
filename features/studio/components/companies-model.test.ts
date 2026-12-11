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
