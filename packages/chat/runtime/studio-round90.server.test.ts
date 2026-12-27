import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  ...[
    'must not rise so slightly above 28 ms under reduced load',
    'must not rise so slightly above 28 ms with increased traffic',
    'must not rise so slightly above 28 ms during reduced capacity',
    'must not rise above 28 total dropped packets',
  ].map((clause, i): ChatCase => ({
    id: `bound-${i}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 ${clause}.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
  {
    id: 'did-not-rise-consistently-tp',
    source: 'Latency did not rise so consistently more than 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'did-not-rise-consistently-lat',
    source: 'Latency did not rise so consistently more than 2 throughput paths increased.',
    claim: 'Increase latency.',
    accept: false,
  },
  {
    id: 'did-not-rise-tp',
    source: 'Latency did not rise so throughput increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'did-not-rise-lat',
    source: 'Latency did not rise so throughput increased.',
    claim: 'Increase latency.',
    accept: false,
  },
  {
    id: 'did-not-rise-we-tp',
    source: 'Latency did not rise so we increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'did-not-rise-we-lat',
    source: 'Latency did not rise so we increased throughput.',
    claim: 'Increase latency.',
    accept: false,
  },
  {
    id: 'not-so-interested',
    source: 'I am not so interested in public companies.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'not-so-many',
    source: 'I do not want so many public companies that are slow.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'havent-so-closely',
    source: "I haven't worked so closely with public companies.",
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  ...[
    'starting the following Monday',
    'starting the next Friday',
    'starting the coming April',
    'spaced three weeks apart',
    'lasting two months',
  ].map((tail, i): ChatCase => ({
    id: `dur-part-${i}`,
    source: `I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months ${tail}.`,
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  })),
  ...[
    'starting the fifth venture',
    'starting the first venture',
    'starting the last venture',
    'starting 5 ventures',
    'starting the other ventures',
  ].map((tail, i): ChatCase => ({
    id: `np-ctrl-${i}`,
    source: `I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas ${tail}.`,
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  })),
];

test('Round-90 checkedAnswer and live HTTP enforce modifier-safe bounds, negated causal so, and duration participles', async () => {
  await assertStudioCases(cases);
});
