import { expect, test } from 'bun:test';

import { boardSummaryKeyOf, summarizeOpenings } from '@repo/jobs/contract/board-summaries';

const now = Date.parse('2026-12-10T12:00:00Z');

test('boardSummaryKeyOf normalizes case and Lever EU flag', () => {
  expect(boardSummaryKeyOf({ provider: 'ashby', eu: false, name: 'Linear' })).toBe('ashby:linear');
  expect(boardSummaryKeyOf({ provider: 'lever', eu: true, name: 'Acme' })).toBe('lever:eu:acme');
});

test('summarizeOpenings counts active SWE roles, excludes expired postings, and captures pay and workplaces', () => {
  const summary = summarizeOpenings(
    'ashby:fernwick',
    'https://jobs.ashbyhq.com/fernwick',
    [
      {
        title: 'Senior Software Engineer',
        department: 'Engineering',
        workplace: 'Remote',
        postedAt: '2026-12-08T10:00:00Z',
        pay: '$190k–$230k',
      },
      {
        title: 'Product Designer',
        department: 'Design',
        workplace: 'Hybrid',
        postedAt: '2026-12-09T10:00:00Z',
        pay: '$160k',
      },
      {
        title: 'Closed Staff Engineer',
        department: 'Engineering',
        workplace: 'On-site',
        postedAt: '2026-12-09T12:00:00Z',
        closesAt: '2026-12-09T15:00:00Z',
      },
    ],
    '2026-12-10T12:00:00.000Z',
    now,
  );
  expect(summary).toEqual({
    id: 'ashby:fernwick',
    boardUrl: 'https://jobs.ashbyhq.com/fernwick',
    totalOpenings: 2,
    sweOpenings: 1,
    newestPostedAt: '2026-12-09T10:00:00.000Z',
    newestSweAt: '2026-12-08T10:00:00.000Z',
    workplaces: ['Remote', 'Hybrid'],
    paySummary: '$190k–$230k',
    checkedAt: '2026-12-10T12:00:00.000Z',
  });
});
