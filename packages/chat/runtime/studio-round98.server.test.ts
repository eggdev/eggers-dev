import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'b1-count-bad',
    source: 'We reduce latency and count errors.',
    claim: 'We reduce errors.',
    accept: false,
  },
  {
    id: 'b1-count-ok',
    source: 'We reduce latency. We count errors.',
    claim: 'We reduce latency and count errors.',
    accept: true,
  },
  {
    id: 'b1-reported-bad',
    source: 'We reduced latency and reported cache misses.',
    claim: 'We reduced cache misses.',
    accept: false,
  },
  {
    id: 'b1-or-even',
    source: 'We did not reduce latency, or even measure throughput.',
    claim: 'We did not reduce throughput.',
    accept: false,
  },
  {
    id: 'b2-testing-bad',
    source: 'Developers testing software never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'b2-os-ok',
    source: 'The client operating system did not crash so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'b4-being',
    source:
      'I used to prefer early-stage companies, but I now avoid joining large companies and also being employed by early-stage companies.',
    claim: 'I prefer early-stage companies.',
    accept: false,
    stages: ['early'],
  },
  {
    id: 'b4-going',
    source:
      'I used to prefer public companies, but I now avoid joining large companies and also going to work for public companies.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'b5-endash-ok',
    source: 'I used to avoid early-stage companies\u2013I now prefer early-stage companies.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'g6-bellhops-ok',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise so 2 bellhops increased throughput.',
    claim: 'Increase throughput and track latency.',
    accept: true,
  },
  {
    id: 'g6-llmops-bad',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 llmops dropped connections.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
];

test('Round-98 checkedAnswer and HTTP enforce B1, B2, B4, B5, and G6', async () => {
  await assertStudioCases(cases);
});
