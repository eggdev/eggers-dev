import { expect, test } from 'bun:test';

import * as Filters from '@features/studio/model/companies-filters';

test('opening sort options parse known values and fall back to newest descending', () => {
  expect(Filters.parseOpeningSortOption('pay:asc')).toEqual({ sortBy: 'pay', sortDir: 'asc' });
  expect(Filters.parseOpeningSortOption('title:asc')).toEqual({
    sortBy: 'title',
    sortDir: 'asc',
  });
  expect(Filters.parseOpeningSortOption('nonsense')).toEqual({
    sortBy: 'newest',
    sortDir: 'desc',
  });
});

test('filter option lists cover every value', () => {
  expect(Filters.postedFilterOptions.map((option) => option.value)).toEqual([
    'any',
    '24h',
    '7d',
    '30d',
  ]);
  expect(Filters.workplaceFilterOptions.map((option) => option.value)).toEqual([
    'all',
    'Remote',
    'Hybrid',
    'On-site',
  ]);
  expect(Filters.openingSortOptions.map((option) => option.value)).toEqual([
    'newest:desc',
    'newest:asc',
    'pay:desc',
    'pay:asc',
    'company:asc',
    'title:asc',
  ]);
});
