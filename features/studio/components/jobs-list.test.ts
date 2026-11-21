import { expect, test } from 'bun:test';

import { countsOf, filterOf, searchWords, shownJobs } from '@features/studio/components/jobs-list';
import type { Job } from '@repo/jobs/contract/jobs';

const base: Job = {
  id: 'j',
  company: 'Fernwick',
  title: 'Platform Engineer',
  place: 'Oslo',
  posting: '',
  url: '',
  source: 'pull',
  postingKey: '',
  companyId: '',
  stage: 'Found',
  listed: true,
  readState: 'done',
  readProblem: '',
  foundAt: '2026-11-21T12:00:00.000Z',
  updatedAt: '2026-11-21T12:00:00.000Z',
};
const jobs: ReadonlyArray<Job> = [
  base,
  {
    ...base,
    id: 'j2',
    company: 'Ottermile',
    title: 'Data Engineer',
    place: 'Remote',
    stage: 'Saved',
  },
  { ...base, id: 'j3', company: 'Brindle', title: 'Designer', stage: 'Closed' },
];

test('"All" leaves out closed jobs, and each stage counts its own', () => {
  expect(countsOf(jobs)).toEqual({
    all: 2,
    found: 1,
    saved: 1,
    applied: 0,
    interviewing: 0,
    closed: 1,
  });
  expect(shownJobs(jobs, filterOf('closed'), []).map((job) => job.id)).toEqual(['j3']);
  expect(filterOf('nonsense').id).toBe('all');
});

test('a search holds each word in the company, the title or the place', () => {
  expect(
    shownJobs(jobs, filterOf('all'), searchWords('engineer OSLO')).map((job) => job.id),
  ).toEqual(['j']);
  expect(
    shownJobs(jobs, filterOf('all'), searchWords('ottermile remote')).map((job) => job.id),
  ).toEqual(['j2']);
  expect(shownJobs(jobs, filterOf('all'), searchWords('designer'))).toEqual([]);
});
