import { expect, test } from 'bun:test';

import * as Checks from '@repo/bank/contract/checks';

test('a month is YYYY-MM, and an empty one is not set yet', () => {
  expect(Checks.monthOf(2024, 3)).toBe('2024-03');
  expect(Checks.partsOf('2024-03')).toEqual({ year: 2024, month: 3 });
  expect(Checks.partsOf('2024-3')).toBeUndefined();
  expect(Checks.monthProblem('')).toBeUndefined();
  expect(Checks.monthProblem('2024-12')).toBeUndefined();
  expect(Checks.monthProblem('2024-13')).toBe('Choose a month and a year.');
  expect(Checks.monthProblem('March')).toBe('Choose a month and a year.');
  expect(Checks.monthProblem('1900-01')).toBe('Choose a year from 1950 to 2100.');
});

test('an end before the start is refused, and an end in the start month is not', () => {
  expect(Checks.datesProblem({ start: '2022-03', end: '2021-12' })).toBe(
    'The end comes before the start. Choose an end on or after the start.',
  );
  expect(Checks.datesProblem({ start: '2022-03', end: '2022-03' })).toBeUndefined();
  expect(Checks.datesProblem({ start: '2022-03', end: '' })).toBeUndefined();
  expect(Checks.datesProblem({ start: '', end: '2021-01' })).toBeUndefined();
  expect(Checks.datesProblem({ start: '2022-3', end: '' })).toBe('Choose a month and a year.');
});

test('dates read in words, with "now" for a role held now', () => {
  expect(Checks.monthLabel('2024-03')).toBe('March 2024');
  expect(Checks.datesLabel({ start: '2021-03', end: '' })).toBe('March 2021 to now');
  expect(Checks.datesLabel({ start: '2018-01', end: '2022-06' })).toBe('January 2018 to June 2022');
  expect(Checks.datesLabel({ start: '', end: '2022-06' })).toBe('');
});

test('a website saves as the https origin of a bare domain or a whole link', () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    ['nba.com', 'https://nba.com'],
    ['  NBA.com  ', 'https://nba.com'],
    ['nba.com/teams?season=2024#top', 'https://nba.com'],
    ['https://www.NBA.com/', 'https://www.nba.com'],
    ['http://careers.nba.com/jobs/12', 'https://careers.nba.com'],
    ['HTTPS://nba.com.', 'https://nba.com'],
    ['nba.co.uk', 'https://nba.co.uk'],
    ['xn--mnchen-3ya.de', 'https://xn--mnchen-3ya.de'],
  ];
  for (const [typed, stored] of cases) {
    expect(Checks.websiteOf(typed)).toBe(stored);
    expect(Checks.websiteProblem(typed)).toBeUndefined();
  }
  // A stored website saves as itself, so an edit of another field keeps it.
  expect(Checks.websiteOf('https://nba.com')).toBe('https://nba.com');
});

test('an empty website clears it', () => {
  expect(Checks.websiteOf('')).toBe('');
  expect(Checks.websiteOf('   ')).toBe('');
  expect(Checks.websiteProblem('')).toBeUndefined();
});

test('a text that is not a web host is refused with a sentence', () => {
  for (const typed of [
    'nba',
    'localhost',
    'nba.c',
    'nba.123',
    '127.0.0.1',
    'nba..com',
    '-nba.com',
    'nba com',
    'me@nba.com',
    'https://me@nba.com',
    'nba.com:8080',
    'mailto:me@nba.com',
    'ftp://nba.com',
    ['javascript', 'alert(1)'].join(':'),
    'https://',
    `${`${'a'.repeat(60)}.`.repeat(5)}com`,
    `${'a'.repeat(64)}.com`,
  ]) {
    expect(Checks.websiteOf(typed)).toBeUndefined();
    expect(Checks.websiteProblem(typed)).toBe(Checks.notAWebsite);
  }
});

test('a website is labelled by its bare host', () => {
  expect(Checks.websiteLabel('https://nba.com')).toBe('nba.com');
  expect(Checks.websiteLabel('https://www.nba.com')).toBe('nba.com');
  expect(Checks.websiteLabel('https://careers.nba.com')).toBe('careers.nba.com');
  expect(Checks.websiteLabel('')).toBe('');
});

test('a job keeps the origin of its website, and a side project keeps its whole link', () => {
  const store = 'apps.apple.com/us/app/orbit/id123456?l=en&mt=8';
  expect(Checks.roleWebsiteOf(store, 'job')).toBe('https://apps.apple.com');
  expect(Checks.roleWebsiteOf(store, 'side')).toBe(`https://${store}`);
  expect(Checks.roleWebsiteOf('', 'side')).toBe('');
  expect(Checks.roleWebsiteOf('mailto:me@orbit.example', 'side')).toBeUndefined();
  expect(Checks.roleWebsiteProblem('not a link', 'side')).toBe(Checks.notASideLink);
  expect(Checks.roleWebsiteProblem('not a link', 'job')).toBe(Checks.notAWebsite);
  expect(Checks.roleWebsiteProblem(store, 'side')).toBeUndefined();
});

test('a website is measured as it is stored, with https:// before a bare address', () => {
  const bare = `orbit.example/${'a'.repeat(486)}`;
  expect(bare.length).toBe(500);
  expect(Checks.roleWebsiteOf(bare, 'side')).toHaveLength(508);
  expect(Checks.roleWebsiteProblem(bare, 'side')).toBe(
    'The website has 508 characters with https:// before it. It takes at most 500.',
  );
  expect(
    Checks.roleWebsiteProblem(`https://orbit.example/${'a'.repeat(478)}`, 'side'),
  ).toBeUndefined();
});

test('a side project with a bare site stores it with no lone slash', () => {
  expect(Checks.roleWebsiteOf('orbit.example', 'side')).toBe('https://orbit.example');
  expect(Checks.roleWebsiteOf('https://orbit.example/', 'side')).toBe('https://orbit.example');
});
