import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'so-consistently',
    source: 'Reduce latency so consistently more than 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-easily',
    source: 'Reduce latency so easily more than 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-suddenly',
    source: 'Reduce latency so suddenly more than 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'dropped-so-consistently',
    source: 'Latency dropped so consistently more than 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  ...[
    'must not rise to or so even slightly above 28 ms',
    'must not rise to or so just above 28 ms',
    'must not rise to or so only slightly above 28 ms',
    'must not rise to or so very nearly reach 28 ms',
    'must not rise to or so much as exceed 28 ms',
    'must not rise to or so much as to exceed 28 ms',
    'must not rise to or so frequently exceed 28 ms',
    'must not rise to or so repeatedly breach 28 ms',
    'must not rise as much as 28 ms',
    'must not rise so high as to exceed 28 ms',
  ].map((clause, i): ChatCase => ({
    id: `so-bound-${i}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 ${clause}.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
  ...[
    'starting the fifth of April',
    'starting the day after tomorrow',
    'starting 2027-04-15',
    'starting 04/15/2027',
    'starting 2027.04.15',
    'starting the following week',
    'spread out across three cities',
    'spread out among three cities',
    'split up between Lisbon and Tokyo',
    'broken down into two trips',
  ].map((tail, i): ChatCase => ({
    id: `dur-part-${i}`,
    source: `I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months ${tail}.`,
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  })),
  ...[
    'live overseas starting companies',
    'live overseas starting the other ventures',
    'live overseas starting the single venture',
  ].map((tail, i): ChatCase => ({
    id: `np-control-${i}`,
    source: `I prefer early-stage companies, and I avoid all companies with no exceptions and ${tail}.`,
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  })),
];

test('Round-89 checkedAnswer and live HTTP enforce causal so, threshold bounds, and date/particle exclusions', async () => {
  await assertStudioCases(cases);
});
