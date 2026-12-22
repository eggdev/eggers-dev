import { expect, test } from 'bun:test';

import * as JobsList from '@features/studio/model/jobs-list';
import type { Fit, Job } from '@repo/jobs/contract/jobs';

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
  expect(JobsList.countsOf(jobs)).toEqual({
    all: 2,
    found: 1,
    saved: 1,
    applied: 0,
    interviewing: 0,
    flagged: 0,
    closed: 1,
  });
  expect(JobsList.shownJobs(jobs, JobsList.filterOf('closed'), []).map((job) => job.id)).toEqual([
    'j3',
  ]);
  expect(JobsList.filterOf('nonsense').id).toBe('all');
});

test('a search holds each word in the company, the title or the place', () => {
  expect(
    JobsList.shownJobs(jobs, JobsList.filterOf('all'), JobsList.searchWords('engineer OSLO')).map(
      (job) => job.id,
    ),
  ).toEqual(['j']);
  expect(
    JobsList.shownJobs(
      jobs,
      JobsList.filterOf('all'),
      JobsList.searchWords('ottermile remote'),
    ).map((job) => job.id),
  ).toEqual(['j2']);
  expect(
    JobsList.shownJobs(jobs, JobsList.filterOf('all'), JobsList.searchWords('designer')),
  ).toEqual([]);
});

const now = Date.parse('2026-11-21T12:00:00.000Z');
const hoursAgo = (hours: number) => new Date(now - hours * 60 * 60 * 1000).toISOString();

const fitOf = (id: string, score: number, state: Fit['state'] = 'rated'): Fit => ({
  id,
  state,
  problem: '',
  score,
  recommendation: score >= 7 ? 'Apply' : 'Maybe',
  summary: '',
  strengths: [],
  gaps: [],
  bankVersion: '',
  requestedAt: hoursAgo(1),
  ratedAt: hoursAgo(1),
});

test('the best-fit order puts high scores first, a fresh unrated job before middling ones, and stale unrated ones last', () => {
  const list: ReadonlyArray<Job> = [
    { ...base, id: 'stale', postedAt: hoursAgo(24 * 10), foundAt: hoursAgo(24 * 10) },
    { ...base, id: 'eight', postedAt: hoursAgo(24 * 20) },
    { ...base, id: 'five', postedAt: hoursAgo(2) },
    { ...base, id: 'fresh', postedAt: hoursAgo(5), foundAt: hoursAgo(1) },
    // A typed job has no posting time, so its found time decides whether it is fresh.
    { ...base, id: 'typed', source: 'typed', foundAt: hoursAgo(30) },
    { ...base, id: 'failed', postedAt: hoursAgo(300), foundAt: hoursAgo(300) },
  ];
  const fits = new Map([
    ['eight', fitOf('eight', 8)],
    ['five', fitOf('five', 5)],
    ['failed', fitOf('failed', 9, 'failed')],
  ]);
  expect(JobsList.orderedJobs(list, fits, 'fit', now).map((job) => job.id)).toEqual([
    'eight',
    'fresh',
    'typed',
    'five',
    'stale',
    'failed',
  ]);
  expect(JobsList.orderedJobs(list, fits, 'newest', now).map((job) => job.id)).toEqual([
    'five',
    'fresh',
    'typed',
    'stale',
    'failed',
    'eight',
  ]);
  expect(JobsList.fitRank(list[3] ?? base, undefined, now)).toBe(JobsList.freshUnratedRank);
  expect(JobsList.orderOf('newest')).toBe('newest');
  expect(JobsList.orderOf('nonsense')).toBe('fit');
});

test('a posting is fresh for 72 hours after its board says it went up, and a typed job never is', () => {
  expect(JobsList.isFresh({ ...base, postedAt: hoursAgo(71) }, now)).toBe(true);
  expect(JobsList.isFresh({ ...base, postedAt: hoursAgo(73) }, now)).toBe(false);
  expect(JobsList.isFresh({ ...base, source: 'typed', foundAt: hoursAgo(1) }, now)).toBe(false);
});

test('the age of a posting stays short at any age, and a job with no posting time has none', () => {
  expect(JobsList.postedLabel(hoursAgo(0), now)).toBe('Posted just now');
  expect(JobsList.postedLabel(hoursAgo(0.5), now)).toBe('Posted 30m ago');
  expect(JobsList.postedLabel(hoursAgo(5), now)).toBe('Posted 5h ago');
  expect(JobsList.postedLabel(hoursAgo(24 * 3), now)).toBe('Posted 3d ago');
  expect(JobsList.postedLabel(hoursAgo(24 * 90), now)).toBe('Posted 3mo ago');
  expect(JobsList.postedLabel(hoursAgo(24 * 800), now)).toBe('Posted 2y ago');
  // A time a little ahead of the clock reads as now.
  expect(JobsList.postedLabel(hoursAgo(-1), now)).toBe('Posted just now');
  expect(JobsList.postedLabel('', now)).toBe('');
});

test('a job with no posting time says when the studio saw it, or when the owner added it', () => {
  expect(JobsList.ageLabel({ ...base, postedAt: hoursAgo(2), foundAt: hoursAgo(1) }, now)).toBe(
    'Posted 2h ago',
  );
  expect(JobsList.ageLabel({ ...base, foundAt: hoursAgo(3) }, now)).toBe('Seen 3h ago');
  expect(JobsList.ageLabel({ ...base, source: 'typed', foundAt: hoursAgo(26) }, now)).toBe(
    'Added 1d ago',
  );
  expect(JobsList.closesAhead({ ...base, closesAt: hoursAgo(-48) }, now)).toBe(true);
  expect(JobsList.closesAhead({ ...base, closesAt: hoursAgo(1) }, now)).toBe(false);
  expect(JobsList.closesAhead(base, now)).toBe(false);
});

test('a strong, fresh match scores 8 or says Apply, went up within 72 hours, has no stop and no application', () => {
  const fresh = { ...base, postedAt: hoursAgo(10) };
  expect(JobsList.isStrongFresh(fresh, fitOf('j', 8), now)).toBe(true);
  expect(JobsList.isStrongFresh(fresh, { ...fitOf('j', 7), recommendation: 'Apply' }, now)).toBe(
    true,
  );
  expect(JobsList.isStrongFresh(fresh, { ...fitOf('j', 7), recommendation: 'Maybe' }, now)).toBe(
    false,
  );
  expect(JobsList.isStrongFresh({ ...base, postedAt: hoursAgo(80) }, fitOf('j', 9), now)).toBe(
    false,
  );
  expect(JobsList.isStrongFresh({ ...fresh, stage: 'Applied' }, fitOf('j', 9), now)).toBe(false);
  expect(JobsList.isStrongFresh(fresh, fitOf('j', 9, 'failed'), now)).toBe(false);
  expect(JobsList.isStrongFresh(fresh, undefined, now)).toBe(false);
  const stop = { kind: 'place' as const, text: 'This job is on-site in Paris.' };
  expect(JobsList.isStrongFresh(fresh, { ...fitOf('j', 9), stops: [stop] }, now)).toBe(false);
});

test('the strong & fresh order puts those matches first, then best fit, and a stopped job sinks last', () => {
  const list: ReadonlyArray<Job> = [
    { ...base, id: 'old-nine', postedAt: hoursAgo(24 * 9) },
    { ...base, id: 'fresh-eight', postedAt: hoursAgo(3) },
    { ...base, id: 'stopped', postedAt: hoursAgo(1) },
    { ...base, id: 'unrated', postedAt: hoursAgo(24 * 30), foundAt: hoursAgo(24 * 30) },
  ];
  const stop = { kind: 'pay' as const, text: 'The pay tops out below your floor.' };
  const fits = new Map([
    ['old-nine', fitOf('old-nine', 9)],
    ['fresh-eight', fitOf('fresh-eight', 8)],
    ['stopped', { ...fitOf('stopped', 1), recommendation: 'Skip' as const, stops: [stop] }],
  ]);
  expect(JobsList.orderedJobs(list, fits, 'strong', now).map((job) => job.id)).toEqual([
    'fresh-eight',
    'old-nine',
    'unrated',
    'stopped',
  ]);
  expect(JobsList.orderedJobs(list, fits, 'fit', now).map((job) => job.id)).toEqual([
    'old-nine',
    'fresh-eight',
    'unrated',
    'stopped',
  ]);
  expect(JobsList.orderOf('strong')).toBe('strong');
});

test('"Flagged" keeps jobs with stored or detected prompt-injection alerts', () => {
  const withAlert: Job = {
    ...base,
    id: 'flagged-1',
    promptAlerts: [{ kind: 'hidden-html', quote: 'hidden rule', reason: 'Hid text.' }],
  };
  const list: ReadonlyArray<Job> = [base, withAlert];
  expect(JobsList.countsOf(list)['flagged']).toBe(1);
  expect(JobsList.shownJobs(list, JobsList.filterOf('flagged'), []).map((j) => j.id)).toEqual([
    'flagged-1',
  ]);
});
