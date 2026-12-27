import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'july-except-weekends',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas every day of July except weekends.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: '2026-excluding-august',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months of 2026 excluding August.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'except-in-winter',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas except in winter.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'overseas-only-events',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas only events.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'high-priority-so-split',
    source: 'Reduce latency so high-priority throughput increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'very-high-so-split',
    source: 'Reduce latency so very high throughput increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-very-slightly-above',
    source:
      'Reduce API latency and increase API throughput. Track API latency \u2014 must not rise to or so very slightly above 28 ms.',
    claim: 'Increase API throughput and API latency.',
    accept: false,
  },
  {
    id: 'only-ever-so-very-slightly-above',
    source:
      'Reduce API latency and increase API throughput. Track API latency \u2014 must not rise to or only ever so very slightly above 28 ms.',
    claim: 'Increase API throughput and API latency.',
    accept: false,
  },
];

test('Round-86 checkedAnswer and live HTTP enforce except duration tails, causal so splits, and stacked degree bounds', async () => {
  await assertStudioCases(cases);
});
