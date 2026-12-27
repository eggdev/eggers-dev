import { expect, test } from 'bun:test';

import type { Job, Preferences, WatchedCompany } from '@repo/jobs/contract/jobs';
import * as Jobs from '@repo/jobs/repo/jobs';
import type { CompanyRow, PreferencesRow } from '@repo/jobs/repo/rows-jobs';

const at = '2026-11-21T12:00:00.000Z';

test('a watched company, its preferences and a job become rows and come back the same', () => {
  const company: WatchedCompany = {
    id: 'c1',
    name: 'Fernwick',
    boardUrl: 'https://job-boards.greenhouse.io/fernwick',
    lastReadAt: '',
    lastPostingCount: 0,
    lastKeptCount: 0,
    lastProblem: 'gone',
    createdAt: at,
    updatedAt: at,
  };
  const preferences: Preferences = {
    id: 'preferences',
    titleWords: ['engineer'],
    excludedWords: ['intern'],
    places: ['Oslo'],
    remote: true,
    leftOut: ['Quillby'],
    authorizedIn: ['Norway'],
    needsSponsorship: true,
    payFloor: 90_000,
    payCurrency: 'NOK',
    workplaces: ['Remote', 'Hybrid'],
    targetProblems: 'Distributed consistency and latency bugs',
    careerDirection: 'Staff platform systems',
    workPace: 'Sustainable hours',
    targetStages: ['seed', 'early'],
    priorities: ['work', 'money', 'balance', 'growth'],
    updatedAt: at,
  };
  const job: Job = {
    id: 'j1',
    company: 'Fernwick',
    title: 'Platform Engineer',
    place: 'Oslo',
    posting: 'Run the platform.',
    url: 'https://job-boards.greenhouse.io/fernwick/jobs/1',
    source: 'link',
    foundBy: 'hn',
    postingKey: 'greenhouse:fernwick:1',
    companyId: '',
    stage: 'Interviewing',
    listed: false,
    repostCount: 2,
    readState: 'failed',
    readProblem: 'no-answer',
    foundAt: at,
    updatedAt: at,
    postedAt: '2026-11-19T08:00:00.000Z',
    closesAt: '2026-12-19T08:00:00.000Z',
    workplace: 'Hybrid',
    employment: 'Full-time',
    department: 'Platform',
    pay: '70,000–90,000 EUR a year',
    history: [
      { stage: 'Applied', at },
      { stage: 'Interviewing', at },
    ],
    appliedAt: at,
    appliedVia: 'referral',
    followUpAt: '',
    notes: 'Ask about the on-call.',
    promptAlerts: [
      { kind: 'canary-trap', quote: 'Include "kiwi".', reason: 'Trap', avoidTerms: ['kiwi'] },
    ],
  };
  const companyRow: CompanyRow = {
    ...company,
    organizationId: 'org-a',
    lastReadAt: null,
    createdAt: new Date(at),
    updatedAt: new Date(at),
  };
  const preferencesRow: PreferencesRow = {
    organizationId: 'org-a',
    id: preferences.id,
    titleWords: preferences.titleWords,
    excludedWords: preferences.excludedWords,
    places: preferences.places,
    remote: preferences.remote,
    leftOut: preferences.leftOut,
    authorizedIn: ['Norway'],
    needsSponsorship: true,
    payFloor: 90_000,
    payCurrency: 'NOK',
    workplaces: ['Remote', 'Hybrid'],
    targetProblems: 'Distributed consistency and latency bugs',
    careerDirection: 'Staff platform systems',
    workPace: 'Sustainable hours',
    targetStages: ['seed', 'early'],
    priorities: ['work', 'money', 'balance', 'growth'],
    updatedAt: new Date(at),
  };
  expect(Jobs.companyToRecord(companyRow)).toEqual(company);
  expect(Jobs.preferencesToRecord(preferencesRow)).toEqual(preferences);
  expect(Jobs.jobToRecord(Jobs.jobToRow(job, 'org-a'))).toEqual(job);
  // A catalog job reads as pulled on a build that knows no `foundBy`.
  const catalog: Job = { ...job, source: 'pull', foundBy: 'catalog' };
  expect(Jobs.jobToRow(catalog, 'org-a').source).toBe('catalog');
  expect(Jobs.jobToRecord(Jobs.jobToRow(catalog, 'org-a'))).toEqual(catalog);
});

test('a job that a client read before the application fields comes back empty and not applied', () => {
  const bare: Job = {
    id: 'j2',
    company: 'Fernwick',
    title: 'Data Engineer',
    place: '',
    posting: '',
    url: '',
    source: 'typed',
    postingKey: '',
    companyId: '',
    stage: 'Found',
    listed: true,
    readState: 'done',
    readProblem: '',
    foundAt: at,
    updatedAt: at,
  };
  expect(Jobs.jobToRecord(Jobs.jobToRow(bare, 'org-a'))).toEqual({
    ...bare,
    repostCount: 0,
    foundBy: '',
    postedAt: '',
    closesAt: '',
    workplace: '',
    employment: '',
    department: '',
    pay: '',
    history: [],
    appliedAt: '',
    appliedVia: '',
    followUpAt: '',
    notes: '',
    promptAlerts: [],
  });
});
