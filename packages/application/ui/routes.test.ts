import { expect, test } from 'bun:test';

import * as Routes from '@repo/application/ui/routes';
import { Option } from 'effect';

test('parses and prints URL-synced search params for all filtered Studio routes', () => {
  const jobs = Option.getOrThrow(
    Routes.WebRoute.parse('/studio/jobs?stage=applied&order=newest&q=maps&pick=Apply'),
  );
  expect(jobs._tag).toBe('Jobs');
  if (jobs._tag === 'Jobs') {
    expect(jobs.search).toEqual({
      stage: 'applied',
      order: 'newest',
      q: 'maps',
      pick: 'Apply',
    });
  }

  const applications = Option.getOrThrow(
    Routes.WebRoute.parse('/studio/jobs/applications?status=interviewing'),
  );
  expect(applications._tag).toBe('JobApplications');
  if (applications._tag === 'JobApplications') {
    expect(applications.search).toEqual({ status: 'interviewing' });
  }

  const companies = Option.getOrThrow(
    Routes.WebRoute.parse(
      '/studio/companies?view=jobs&watched=yes&q=acme&sector=ai&size=startup&sort=openings&dir=desc&hasOpenings=yes&keywords=staff&place=remote&workplace=Remote&posted=7d&openingSort=pay&hasPay=true&softwareOnly=true',
    ),
  );
  expect(companies._tag).toBe('Companies');
  if (companies._tag === 'Companies') {
    expect(companies.search).toEqual({
      view: 'jobs',
      watched: 'yes',
      q: 'acme',
      sector: 'ai',
      size: 'startup',
      sort: 'openings',
      dir: 'desc',
      hasOpenings: 'yes',
      keywords: 'staff',
      place: 'remote',
      workplace: 'Remote',
      posted: '7d',
      openingSort: 'pay',
      hasPay: 'true',
      softwareOnly: 'true',
    });
  }

  const company = Option.getOrThrow(
    Routes.WebRoute.parse(
      '/studio/companies/acme?keyword=rust&department=eng&workplace=Remote&order=newest&listed=open',
    ),
  );
  expect(company._tag).toBe('Company');
  if (company._tag === 'Company') {
    expect(company.params).toEqual({ id: 'acme' });
    expect(company.search).toEqual({
      keyword: 'rust',
      department: 'eng',
      workplace: 'Remote',
      order: 'newest',
      listed: 'open',
    });
  }

  const bank = Option.getOrThrow(Routes.WebRoute.parse('/studio/bank?q=sqlite'));
  expect(bank._tag).toBe('Bank');
  if (bank._tag === 'Bank') {
    expect(bank.search).toEqual({ q: 'sqlite' });
  }

  const project = Option.getOrThrow(Routes.WebRoute.parse('/studio/bank/proj-1?tab=facts'));
  expect(project._tag).toBe('BankProject');
  if (project._tag === 'BankProject') {
    expect(project.params).toEqual({ id: 'proj-1' });
    expect(project.search).toEqual({ tab: 'facts' });
  }
});

test('keeps bare paths without search params valid and round-trippable', () => {
  const barePaths = [
    '/studio/jobs',
    '/studio/jobs/applications',
    '/studio/companies',
    '/studio/companies/acme',
    '/studio/bank',
    '/studio/bank/proj-1',
  ];
  for (const path of barePaths) {
    const parsed = Option.getOrThrow(Routes.WebRoute.parse(path));
    expect(Routes.WebRoute.print(parsed)).toBe(path);
  }
});
