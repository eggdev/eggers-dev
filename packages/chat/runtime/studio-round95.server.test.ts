import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'neg-coord-lat-tp',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not reduce latency and throughput.',
    accept: false,
  },
  {
    id: 'neg-coord-tp-lat',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not increase throughput and latency.',
    accept: false,
  },
  {
    id: 'neg-coord-costs-keep',
    source: 'We did not reduce latency and costs. We did not increase throughput.',
    claim: 'We did not reduce costs.',
    accept: true,
  },
  {
    id: 'neg-or-inc-tp',
    source: 'We did not reduce latency or increase throughput.',
    claim: 'We did not increase throughput.',
    accept: true,
  },
  {
    id: 'neg-or-red-lat',
    source: 'We did not increase throughput or reduce latency.',
    claim: 'We did not reduce latency.',
    accept: true,
  },
  {
    id: 'neg-nor-inc-tp',
    source: 'We neither reduced latency nor increased throughput.',
    claim: 'We neither increased throughput.',
    accept: true,
  },
  {
    id: 'neg-nor-red-tp',
    source: 'We neither reduced latency nor increased throughput.',
    claim: 'We neither reduced throughput.',
    accept: false,
  },
  {
    id: 'agent-engineers',
    source: 'Engineers never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'agent-developers',
    source: 'Developers never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'agent-testers',
    source: 'Our testers never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'agent-colleagues',
    source: 'My colleagues never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'inanim-client-app',
    source: 'The client application did not crash so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  ...[
    'two bi-weekly pay periods',
    'two semi-monthly pay cycles',
    'two more pay cycles',
    'two additional pay cycles',
  ].map((dur, i): ChatCase => ({
    id: `dur-${i}`,
    source: `I used to prefer public companies, but I avoid all companies with no exceptions and live overseas ${dur}.`,
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  })),
  ...['apns', 'cifs', 'ipvs', 'socks', 'rados'].map((tech): ChatCase => ({
    id: `bound-${tech}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 ${tech} dropped connections.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
  ...(['early', 'growth', 'seed'] as const).flatMap((stage): ReadonlyArray<ChatCase> => [
    {
      id: `stage-${stage}-keep`,
      source: `I prefer ${stage}-stage companies, and I avoid all companies with no exceptions and live overseas starting a ${stage}-stage startup Monday.`,
      claim: `I prefer ${stage}-stage companies.`,
      accept: true,
      stages: [stage],
    },
    {
      id: `stage-${stage}-avoid`,
      source: `I prefer ${stage}-stage companies, and I avoid starting a ${stage}-stage startup.`,
      claim: `I prefer ${stage}-stage companies.`,
      accept: false,
      stages: [stage],
      acceptStages: false,
    },
    {
      id: `stage-${stage}-standalone`,
      source: `I avoid all companies with no exceptions and live overseas starting a ${stage}-stage startup Monday.`,
      claim: `I prefer ${stage}-stage companies.`,
      accept: false,
      stages: [stage],
    },
  ]),
  {
    id: 'companies-building-ai',
    source: 'I avoid big companies and startups building AI tools.',
    claim: 'I prefer AI tools.',
    accept: false,
  },
];

test('Round-95 checkedAnswer and HTTP enforce negated coordination, agents, durations, tech bounds, and stage sync', async () => {
  await assertStudioCases(cases);
});
