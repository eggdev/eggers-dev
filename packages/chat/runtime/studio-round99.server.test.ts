import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'b1-miss-rate',
    source: 'We reduce latency and cache miss rate.',
    claim: 'We reduce cache miss rate.',
    accept: true,
  },
  {
    id: 'b1-auto-report',
    source: 'We reduce latency and automatically report errors.',
    claim: 'We reduce errors.',
    accept: false,
  },
  {
    id: 'b1-estimated',
    source: 'We reduced latency and estimated costs.',
    claim: 'We reduced costs.',
    accept: false,
  },
  {
    id: 'b2-systems-ok',
    source: 'The client operating systems did not crash so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'b2-server-sw-bad',
    source: 'Developers testing server software never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'b4-founder-led',
    source: 'I prefer small teams. I avoid founder\u2013led early-stage companies.',
    claim: 'I prefer early-stage companies.',
    accept: false,
    stages: ['early'],
  },
  {
    id: 'b4-venture-backed',
    source: 'I prefer small teams. I avoid venture\u2013backed early-stage companies.',
    claim: 'I prefer early-stage companies.',
    accept: false,
    stages: ['early'],
  },
  {
    id: 'b4-pre-seed',
    source: 'I avoid pre\u2013seed companies.',
    claim: 'I prefer seed companies.',
    accept: false,
    stages: ['seed'],
  },
  {
    id: 'b4-rejoining',
    source:
      'I used to prefer early-stage companies, but I now avoid joining large companies and also re\u2013joining early-stage companies.',
    claim: 'I prefer early-stage companies.',
    accept: false,
    stages: ['early'],
  },
  {
    id: 'g6-gops',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 gops dropped connections.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'g6-miops',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 miops dropped connections.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'g6-mlsecops',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 mlsecops dropped connections.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
];

test('Round-99 checkedAnswer and HTTP enforce B1, B2, B4/B5, and G6', async () => {
  await assertStudioCases(cases);
});
