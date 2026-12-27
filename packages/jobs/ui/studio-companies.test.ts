import { expect, test } from 'bun:test';

import type { Company } from '@repo/jobs/contract/companies';
import type { Job, WatchedCompany } from '@repo/jobs/contract/jobs';
import * as Companies from '@repo/jobs/contract/studio-companies';

const directory: ReadonlyArray<Company> = [
  {
    name: 'Fernwick',
    domain: 'fernwick.example',
    status: 'board',
    provider: 'ashby',
    board: 'fernwick',
    careers: '',
  },
  {
    name: 'Fernwick',
    domain: 'fernwick.tools',
    status: 'other-ats',
    provider: 'workday',
    url: 'https://fernwick.tools/jobs',
    careers: '',
  },
];
const watch: WatchedCompany = {
  id: 'w1',
  name: 'Maps team',
  boardUrl: 'https://jobs.ashbyhq.com/fernwick',
  lastReadAt: '',
  lastPostingCount: 0,
  lastKeptCount: 0,
  lastProblem: '',
  createdAt: '',
  updatedAt: '',
};
const job: Job = {
  id: 'j1',
  company: 'Old name',
  title: 'Engineer',
  place: '',
  posting: '',
  url: '',
  source: 'pull',
  postingKey: 'ashby:fernwick:123',
  companyId: '',
  stage: 'Found',
  listed: true,
  readState: 'done',
  readProblem: '',
  foundAt: '',
  updatedAt: '',
};

test('each company has its own route and a renamed board matches the right employer', () => {
  const records = Companies.studioCompanies(
    directory,
    [watch],
    [
      job,
      { ...job, id: 'linked', companyId: watch.id, postingKey: '' },
      { ...job, id: 'candidate', company: 'Fernwick', postingKey: 'greenhouse:different:1' },
    ],
  );
  expect(new Set(records.map((company) => company.id)).size).toBe(3);
  const owner = records.find((company) => company.domain === 'fernwick.example');
  expect(owner?.watched).toBe(true);
  expect(owner?.jobs.map((item) => item.id)).toEqual(['j1', 'linked']);
  expect(records.find((company) => company.domain === 'fernwick.tools')?.jobs).toBeEmpty();
  expect(records.find((company) => company.board?.provider === 'Greenhouse')?.jobs).toHaveLength(1);
});

test('an employer known only from Studio is browsable, including a watched board before its first posting', () => {
  const only = { ...job, company: 'Ångström / R&D', postingKey: '', source: 'typed' as const };
  const records = Companies.studioCompanies(
    [],
    [watch],
    [only, { ...only, id: 'j2' }, { ...only, id: 'blank', company: '' }],
  );
  expect(records).toHaveLength(2);
  expect(records.find((company) => company.watched)?.jobs).toBeEmpty();
  const employer = records.find((company) => company.name === only.company);
  expect(employer?.jobs.map((item) => item.id)).toEqual(['j1', 'j2']);
  expect(employer?.id).not.toContain('/');
});

test('joins company metadata, board summaries, watch state, and highest Fit rating', () => {
  const metadata = new Map([
    [
      'fernwick.example',
      {
        domain: 'fernwick.example',
        sizeBand: 'midsize' as const,
        employees: 850,
        headquarters: 'Boston',
        sector: 'Mapping',
        source: 'wikidata',
        year: 2025,
      },
    ],
  ]);
  const summary = {
    id: 'ashby:fernwick',
    boardUrl: 'https://jobs.ashbyhq.com/fernwick',
    totalOpenings: 8,
    sweOpenings: 4,
    newestPostedAt: '2026-12-10T10:00:00Z',
    newestSweAt: '2026-12-10T10:00:00Z',
    workplaces: ['Remote' as const],
    paySummary: '$180k–$210k',
    checkedAt: '2026-12-10T12:00:00Z',
  };
  const fit = {
    id: job.id,
    state: 'rated' as const,
    problem: '' as const,
    score: 9,
    recommendation: 'Apply' as const,
    summary: 'Great match',
    strengths: [],
    gaps: [],
    bankVersion: 'v1',
    requestedAt: '',
    ratedAt: '2026-12-10T12:00:00Z',
  };
  const records = Companies.studioCompanies(directory, [watch], [job], metadata, [summary], [fit]);
  const owner = records.find((company) => company.domain === 'fernwick.example');
  expect(owner?.metadata?.employees).toBe(850);
  expect(owner?.summary?.sweOpenings).toBe(4);
  expect(owner?.watch?.id).toBe('w1');
  expect(owner?.bestFit?.score).toBe(9);
});
