import { expect, test } from 'bun:test';

import * as SearchLinks from '@repo/jobs/contract/search-links';

function parsedParams(href: string) {
  const url = new URL(href);
  expect(url.origin).toBe('https://www.google.com');
  expect(url.pathname).toBe('/search');
  return url.searchParams;
}

test('returns no links when title words are empty or blank', () => {
  expect(
    SearchLinks.searchLinksOf({ titleWords: [], places: ['Austin, TX'], remote: true }),
  ).toEqual([]);
  expect(
    SearchLinks.searchLinksOf({ titleWords: ['  ', '""'], places: ['New York'], remote: false }),
  ).toEqual([]);
});

test('builds 24h direct ATS board and Google Jobs search URLs with title, place, and remote clauses', () => {
  const links = SearchLinks.searchLinksOf({
    titleWords: ['Staff Engineer', 'Backend Engineer'],
    places: ['Austin, TX', 'New York, NY'],
    remote: true,
  });

  expect(links.map((link) => link.id)).toEqual(['ats-boards', 'google-jobs']);
  expect(links.map((link) => link.label)).toEqual([
    'Search ATS boards (last 24h)',
    'Search Google Jobs (last 24h)',
  ]);

  const atsParams = parsedParams(links[0]?.href ?? '');
  expect(atsParams.get('tbs')).toBe('qdr:d');
  expect(atsParams.get('ibp')).toBeNull();
  const atsQuery = atsParams.get('q') ?? '';
  expect(atsQuery).toContain(
    '(site:boards.greenhouse.io OR site:job-boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.eu.lever.co OR site:jobs.ashbyhq.com OR site:myworkdayjobs.com)',
  );
  expect(atsQuery).toContain('("Staff Engineer" OR "Backend Engineer")');
  expect(atsQuery).toContain('("Austin, TX" OR "New York, NY" OR "remote")');

  const jobsParams = parsedParams(links[1]?.href ?? '');
  expect(jobsParams.get('tbs')).toBe('qdr:d');
  expect(jobsParams.get('ibp')).toBe('htl;jobs');
  expect(jobsParams.get('q')).toBe(
    '("Staff Engineer" OR "Backend Engineer") jobs ("Austin, TX" OR "New York, NY" OR "remote")',
  );
});

test('omits location clause when places are empty and remote is false', () => {
  const links = SearchLinks.searchLinksOf({
    titleWords: ['Platform Engineer'],
    places: [],
    remote: false,
  });

  const atsParams = parsedParams(links[0]?.href ?? '');
  expect(atsParams.get('q')).toBe(
    '(site:boards.greenhouse.io OR site:job-boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.eu.lever.co OR site:jobs.ashbyhq.com OR site:myworkdayjobs.com) "Platform Engineer"',
  );

  const jobsParams = parsedParams(links[1]?.href ?? '');
  expect(jobsParams.get('q')).toBe('("Platform Engineer") jobs');
});

test('sanitizes quotes, deduplicates case-insensitively, and caps title and place counts', () => {
  const links = SearchLinks.searchLinksOf({
    titleWords: [
      ' "Staff"  Engineer ',
      'staff engineer',
      'Principal Engineer',
      'Backend',
      'Distributed Systems',
      'Infrastructure',
      'Platform',
      'Overflow Title',
    ],
    places: [' "Austin" ', 'austin', 'Remote', 'Seattle', 'Boston', 'Denver'],
    remote: true,
  });

  const atsQuery = parsedParams(links[0]?.href ?? '').get('q') ?? '';
  expect(atsQuery).toContain(
    '("Staff Engineer" OR "Principal Engineer" OR "Backend" OR "Distributed Systems" OR "Infrastructure" OR "Platform")',
  );
  expect(atsQuery).not.toContain('Overflow Title');
  expect(atsQuery).toContain('("Austin" OR "Remote" OR "Seattle" OR "Boston")');
  expect(atsQuery).not.toContain('Denver');
  expect(atsQuery.match(/remote/giu)).toHaveLength(1);
});

test('warmPathLinksOf returns no links when company is blank or quotes only', () => {
  expect(SearchLinks.warmPathLinksOf({ company: '', title: 'Staff Engineer' })).toEqual([]);
  expect(SearchLinks.warmPathLinksOf({ company: '  "" \n ', title: 'Staff Engineer' })).toEqual([]);
});

test('warmPathLinksOf builds hiring manager, team engineer, and recruiter LinkedIn searches', () => {
  const links = SearchLinks.warmPathLinksOf({
    company: 'Harbor Systems',
    title: 'Staff Platform Engineer (Remote) - US',
  });

  expect(links.map((link) => link.id)).toEqual(['hiring-manager', 'team-engineers', 'recruiters']);
  expect(links.map((link) => link.label)).toEqual([
    'Find hiring manager',
    'Find team engineers',
    'Find recruiters',
  ]);

  const hmQuery = parsedParams(links[0]?.href ?? '').get('q') ?? '';
  expect(hmQuery).toBe(
    'site:linkedin.com/in "Harbor Systems" "Platform" ("Engineering Manager" OR "Director of Engineering" OR "VP of Engineering" OR "Head of Engineering")',
  );

  const teamQuery = parsedParams(links[1]?.href ?? '').get('q') ?? '';
  expect(teamQuery).toBe(
    'site:linkedin.com/in "Harbor Systems" ("Staff Software Engineer" OR "Principal Engineer" OR "Senior Software Engineer" OR "Platform Engineer")',
  );

  const recruiterQuery = parsedParams(links[2]?.href ?? '').get('q') ?? '';
  expect(recruiterQuery).toBe(
    'site:linkedin.com/in "Harbor Systems" ("Technical Recruiter" OR "Engineering Recruiter" OR "Talent Acquisition")',
  );
});

test('warmPathLinksOf sanitizes quotes/newlines, strips company duplication, and handles generic or manager titles', () => {
  const generic = SearchLinks.warmPathLinksOf({
    company: ' "Acme"\nLabs ',
    title: 'Senior Software Engineer, Infrastructure\n(Hybrid)',
  });
  expect(parsedParams(generic[0]?.href ?? '').get('q')).toBe(
    'site:linkedin.com/in "Acme Labs" "Infrastructure" ("Engineering Manager" OR "Director of Engineering" OR "VP of Engineering" OR "Head of Engineering")',
  );
  expect(parsedParams(generic[1]?.href ?? '').get('q')).toBe(
    'site:linkedin.com/in "Acme Labs" ("Staff Software Engineer" OR "Principal Engineer" OR "Senior Software Engineer" OR "Infrastructure Engineer")',
  );

  const managerRole = SearchLinks.warmPathLinksOf({
    company: 'DataCore',
    title: 'Engineering Manager, Data Platform',
  });
  expect(parsedParams(managerRole[0]?.href ?? '').get('q')).toBe(
    'site:linkedin.com/in "DataCore" "Platform" ("Engineering Manager" OR "Director of Engineering" OR "VP of Engineering" OR "Head of Engineering")',
  );
  expect(parsedParams(managerRole[1]?.href ?? '').get('q')).toBe(
    'site:linkedin.com/in "DataCore" ("Staff Software Engineer" OR "Principal Engineer" OR "Senior Software Engineer")',
  );
});
