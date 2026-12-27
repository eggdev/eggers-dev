import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'starting-in-april',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months starting in April.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'beginning-in-may',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months beginning in May.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'split-between-cities',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months split between Lisbon and Tokyo.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'so-more-than-just',
    source: 'Reduce latency so more than just throughput increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-nearly-all',
    source: 'Reduce latency so nearly all throughput increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  ...['pass', 'clear', 'beat', 'break', 'violate', 'outstrip', 'hit'].map((verb): ChatCase => ({
    id: `ever-so-${verb}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 must not rise to or ever so slightly ${verb} 28 ms.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
];

test('Round-87 checkedAnswer and live HTTP enforce participle durations, causal quantifiers, and threshold verbs', async () => {
  await assertStudioCases(cases);
});
