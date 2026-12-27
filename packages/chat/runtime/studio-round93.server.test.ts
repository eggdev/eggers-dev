import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'res-rise-high',
    source: 'Latency never rose so high requests failed.',
    claim: 'Requests failed.',
    accept: false,
  },
  {
    id: 'res-climb-high',
    source: 'Costs never climbed so high profits fell.',
    claim: 'Profits fell.',
    accept: false,
  },
  {
    id: 'res-set-queue',
    source: 'We never set the maximum queue size so low throughput dropped.',
    claim: 'Throughput dropped.',
    accept: false,
  },
  {
    id: 'expected-pub',
    source: 'The job was not what I expected so I prefer public companies.',
    claim: 'I prefer public companies.',
    accept: true,
    stages: ['public'],
  },
  {
    id: 'expected-rollout',
    source: 'The rollout did not go as expected so we increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'expected-delays',
    source: 'The delays were not as bad as we expected so we increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'dur-pay-periods',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two pay periods.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'dur-billing-cycles',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two billing cycles.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'venture-next-week',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas starting the first venture next week.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'crash-so-many',
    source: 'We never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'bound-redis',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 Redis dropped connections.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'neg-rise-reduce-lat',
    source: 'Latency did not rise so 2 engineers reduced latency.',
    claim: 'Reduce latency.',
    accept: true,
  },
  {
    id: 'neg-rise-inc-lat',
    source: 'Latency did not rise so 2 engineers reduced latency.',
    claim: 'Increase latency.',
    accept: false,
  },
];

test('Round-93 checkedAnswer and live HTTP enforce resultatives, expected causal so, durations, Redis bounds, and negated cues', async () => {
  await assertStudioCases(cases);
});
