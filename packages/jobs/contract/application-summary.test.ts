import { expect, test } from 'bun:test';

import * as ApplicationSummary from '@repo/jobs/contract/application-summary';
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
  foundAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-01T12:00:00.000Z',
};

const appliedJob = (id: string, fields: Partial<Job>): Job => ({
  ...base,
  id,
  stage: 'Applied',
  postedAt: '2026-11-01T00:00:00.000Z',
  appliedAt: '2026-11-03T00:00:00.000Z',
  history: [{ stage: 'Applied', at: '2026-11-03T00:00:00.000Z' }],
  ...fields,
});

test('the summary counts the stages, the answers by how the owner applied, and the days to apply', () => {
  const jobs: ReadonlyArray<Job> = [
    base,
    appliedJob('a', { appliedVia: 'cold' }),
    appliedJob('b', { appliedVia: 'cold', appliedAt: '2026-11-05T00:00:00.000Z' }),
    // Interviewed, then closed: it still answered.
    appliedJob('c', {
      appliedVia: 'referral',
      stage: 'Closed',
      appliedAt: '2026-11-02T00:00:00.000Z',
      history: [
        { stage: 'Applied', at: '2026-11-02T00:00:00.000Z' },
        { stage: 'Interviewing', at: '2026-11-06T00:00:00.000Z' },
        { stage: 'Closed', at: '2026-11-20T00:00:00.000Z' },
      ],
    }),
    // A job from before the history, at Interviewing, with no time of its own.
    { ...base, id: 'd', stage: 'Interviewing' },
  ];
  const summary = ApplicationSummary.summaryOf(jobs);
  expect(summary.byStage).toEqual({
    Found: 1,
    Saved: 0,
    Applied: 2,
    Interviewing: 1,
    Offer: 0,
    Closed: 1,
  });
  expect(summary.total).toEqual({ applied: 4, responded: 2 });
  expect(summary.byWay).toEqual([
    { way: 'cold', responses: { applied: 2, responded: 0 } },
    { way: 'referral', responses: { applied: 1, responded: 1 } },
    { way: 'recruiter', responses: { applied: 0, responded: 0 } },
    { way: 'other', responses: { applied: 0, responded: 0 } },
    { way: '', responses: { applied: 1, responded: 1 } },
  ]);
  expect(summary.daysToApply).toBe(2);
  expect(summary.timed).toBe(3);
  expect(ApplicationSummary.rateLabel(summary.total)).toBe('50%');
  expect(ApplicationSummary.rateLabel({ applied: 0, responded: 0 })).toBe('–');
});

test('a follow-up is due once its date passed while the job is still at Applied', () => {
  const now = Date.parse('2026-11-12T00:00:00.000Z');
  expect(
    ApplicationSummary.followUpDue(
      appliedJob('a', { followUpAt: '2026-11-10T00:00:00.000Z' }),
      now,
    ),
  ).toBe(true);
  expect(
    ApplicationSummary.followUpDue(
      appliedJob('a', { followUpAt: '2026-11-13T00:00:00.000Z' }),
      now,
    ),
  ).toBe(false);
  expect(ApplicationSummary.followUpDue(appliedJob('a', { followUpAt: '' }), now)).toBe(false);
  expect(
    ApplicationSummary.followUpDue(
      appliedJob('a', { stage: 'Interviewing', followUpAt: '2026-11-10T00:00:00.000Z' }),
      now,
    ),
  ).toBe(false);
});

test('the median takes the middle value, or the mean of the middle two', () => {
  expect(ApplicationSummary.median([])).toBeUndefined();
  expect(ApplicationSummary.median([5, 1, 3])).toBe(3);
  expect(ApplicationSummary.median([4, 1, 3, 2])).toBe(2.5);
});
