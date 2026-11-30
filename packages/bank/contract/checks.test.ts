import { expect, test } from 'bun:test';

import {
  datesLabel,
  datesProblem,
  monthLabel,
  monthOf,
  monthProblem,
  partsOf,
} from '@repo/bank/contract/checks';

test('a month is YYYY-MM, and an empty one is not set yet', () => {
  expect(monthOf(2024, 3)).toBe('2024-03');
  expect(partsOf('2024-03')).toEqual({ year: 2024, month: 3 });
  expect(partsOf('2024-3')).toBeUndefined();
  expect(monthProblem('')).toBeUndefined();
  expect(monthProblem('2024-12')).toBeUndefined();
  expect(monthProblem('2024-13')).toBe('Choose a month and a year.');
  expect(monthProblem('March')).toBe('Choose a month and a year.');
  expect(monthProblem('1900-01')).toBe('Choose a year from 1950 to 2100.');
});

test('an end before the start is refused, and an end in the start month is not', () => {
  expect(datesProblem({ start: '2022-03', end: '2021-12' })).toBe(
    'The end comes before the start. Choose an end on or after the start.',
  );
  expect(datesProblem({ start: '2022-03', end: '2022-03' })).toBeUndefined();
  expect(datesProblem({ start: '2022-03', end: '' })).toBeUndefined();
  expect(datesProblem({ start: '', end: '2021-01' })).toBeUndefined();
  expect(datesProblem({ start: '2022-3', end: '' })).toBe('Choose a month and a year.');
});

test('dates read in words, with "now" for a role held now', () => {
  expect(monthLabel('2024-03')).toBe('March 2024');
  expect(datesLabel({ start: '2021-03', end: '' })).toBe('March 2021 to now');
  expect(datesLabel({ start: '2018-01', end: '2022-06' })).toBe('January 2018 to June 2022');
  expect(datesLabel({ start: '', end: '2022-06' })).toBe('');
});
