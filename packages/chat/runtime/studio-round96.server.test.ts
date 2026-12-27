import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  ...(['early', 'growth', 'seed'] as const).map((stage): ChatCase => ({
    id: `coord-avoid-${stage}`,
    source: `I used to prefer ${stage}-stage companies, but I now avoid joining large companies and starting a ${stage}-stage startup.`,
    claim: `I prefer ${stage}-stage companies.`,
    accept: false,
    stages: [stage],
  })),
  {
    id: 'coord-avoid-ai',
    source: 'I used to prefer AI tools, but I now avoid building web apps and building AI tools.',
    claim: 'I prefer AI tools.',
    accept: false,
  },
  ...[
    'The developers at Acme',
    'The engineers on call',
    'The engineers in London',
    'Our developers in Berlin',
    'The developers working remotely',
  ].map((agent, i): ChatCase => ({
    id: `agent-${i}`,
    source: `${agent} never crashed so many servers latency increased.`,
    claim: 'Latency increased.',
    accept: false,
  })),
  ...['measure', 'track', 'report', 'test'].flatMap((verb): ReadonlyArray<ChatCase> => [
    {
      id: `dir-${verb}-and`,
      source: `We did not reduce latency. We did not ${verb} throughput.`,
      claim: 'We did not reduce latency and throughput.',
      accept: false,
    },
    {
      id: `dir-${verb}-or`,
      source: `We did not reduce latency. We did not ${verb} throughput.`,
      claim: 'We did not reduce latency or throughput.',
      accept: false,
    },
  ]),
  {
    id: 'comma-or-keep',
    source: 'We did not reduce latency, or increase throughput.',
    claim: 'We did not increase throughput.',
    accept: true,
  },
  {
    id: 'comma-or-pos-reject',
    source: 'We did not reduce latency, or increase throughput.',
    claim: 'Increase throughput.',
    accept: false,
  },
  {
    id: 'dur-double-space',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two more pay  periods.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'bound-rails',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 rails dropped connections.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  ...['shops', 'workshops', 'laptops'].map((word): ChatCase => ({
    id: `plural-${word}`,
    source: `Latency did not rise so 2 ${word} increased throughput.`,
    claim: 'Increase throughput.',
    accept: true,
  })),
];

test('Round-96 checkedAnswer and HTTP enforce coordinated avoidance, agents, directions, durations, and rails', async () => {
  await assertStudioCases(cases);
});
