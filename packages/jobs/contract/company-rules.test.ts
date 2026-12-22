import { expect, test } from 'bun:test';

import * as CompanyRules from '@repo/jobs/contract/company-rules';
import type { Job } from '@repo/jobs/contract/jobs';

const now = Date.UTC(2026, 11, 1, 12);
const daysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000).toISOString();

let serial = 0;
const job = (fields: Partial<Job>): Job => ({
  id: `j${(serial += 1)}`,
  company: 'Fernwick',
  title: 'Platform Engineer',
  place: 'Oslo',
  posting: '',
  url: '',
  source: 'typed',
  postingKey: '',
  companyId: '',
  stage: 'Found',
  listed: true,
  readState: 'done',
  readProblem: '',
  foundAt: daysAgo(1),
  updatedAt: daysAgo(1),
  ...fields,
});

test('a company name compares without its case and legal suffix', () => {
  expect(CompanyRules.companyKeyOf('Google LLC')).toBe('google');
  expect(CompanyRules.companyKeyOf('  Fernwick, Inc. ')).toBe('fernwick');
});

test("Google's cap counts the owner's applications of the last 30 days and warns at 3", () => {
  const target = job({ company: 'Google' });
  const sent = [job({ company: 'Google', appliedAt: daysAgo(3), stage: 'Applied' })];
  expect(CompanyRules.companyNotesOf(target, sent, now)).toEqual([
    {
      text: 'Google takes at most 3 applications from one person in 30 days, and asks you to wait at least a year before you apply again for the same type of role.',
      warn: false,
    },
    { text: 'You sent Google 1 application in the last 30 days, so 2 of 3 are left.', warn: false },
  ]);
  const three = [
    ...sent,
    job({ company: 'google', appliedAt: daysAgo(10) }),
    job({ company: 'Google LLC', appliedAt: daysAgo(29) }),
    job({ company: 'Google', appliedAt: daysAgo(31) }),
  ];
  expect(CompanyRules.companyNotesOf(target, three, now)[1]).toEqual({
    text: 'You sent Google 3 applications in the last 30 days, so 0 of 3 are left.',
    warn: true,
  });
});

test("Amazon's rule counts the open applications", () => {
  const notes = CompanyRules.companyNotesOf(
    job({ company: 'Amazon' }),
    [job({ company: 'AWS', stage: 'Interviewing' }), job({ company: 'Amazon', stage: 'Closed' })],
    now,
  );
  expect(notes.map((note) => note.text)).toContain(
    'You have 1 application open at Amazon, of 10 at a time.',
  );
});

test('another recent application at the same company warns; an old one or another company does not', () => {
  const target = job({});
  expect(CompanyRules.companyNotesOf(target, [job({ appliedAt: daysAgo(12) })], now)).toEqual([
    { text: 'You applied to 1 other job at Fernwick in the last 30 days.', warn: true },
  ]);
  expect(
    CompanyRules.companyNotesOf(
      target,
      [job({ appliedAt: daysAgo(45) }), job({ company: 'Quillby', appliedAt: daysAgo(2) })],
      now,
    ),
  ).toEqual([]);
});

test("a Lever posting the owner applied to says when Lever's default block of a second application ends", () => {
  const applied = job({ postingKey: 'lever:fernwick:abc', appliedAt: '2026-10-15T09:00:00.000Z' });
  expect(CompanyRules.companyNotesOf(applied, [], now)).toEqual([
    {
      text: 'This posting is on Lever, which by default blocks a second application to it for 6 months: until 15 Apr 2027.',
      warn: false,
    },
  ]);
  expect(CompanyRules.companyNotesOf(job({ postingKey: 'lever:fernwick:abc' }), [], now)).toEqual(
    [],
  );
  expect(
    CompanyRules.companyNotesOf(
      job({ postingKey: 'greenhouse:fernwick:1', appliedAt: daysAgo(5) }),
      [],
      now,
    ),
  ).toEqual([]);
});
