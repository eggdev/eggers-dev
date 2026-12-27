import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'so-only-estimated',
    source: 'Reduce latency so only an estimated 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-just-about',
    source: 'Reduce latency so just about 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-quickly-exceed',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or so quickly exceed 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'so-rapidly-pass',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or so rapidly pass 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'so-swiftly-cross',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or so swiftly cross 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  ...[
    'starting Monday',
    'starting tomorrow',
    'starting 15 April',
    'starting mid-April',
    'split evenly between Lisbon and Tokyo',
  ].map((tail, i): ChatCase => ({
    id: `dur-part-${i}`,
    source: `I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months ${tail}.`,
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  })),
  {
    id: 'np-starting-companies',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas starting companies.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
];

test('Round-88 checkedAnswer and live HTTP enforce approx causal so, gradable bounds, and participle dates', async () => {
  await assertStudioCases(cases);
});
