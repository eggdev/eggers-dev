import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  ...(['or', 'nor'] as const).flatMap((conj) =>
    (['measure', 'track', 'report', 'test', 'monitor'] as const).map((verb): ChatCase => ({
      id: `comma-${conj}-${verb}`,
      source: `We did not reduce latency, ${conj} ${verb} throughput.`,
      claim: 'We did not reduce throughput.',
      accept: false,
    })),
  ),
  {
    id: 'comma-or-measure-keep',
    source: 'We did not reduce latency, or measure throughput.',
    claim: 'We did not reduce latency, or measure throughput.',
    accept: true,
  },
  {
    id: 'cache-misses-reject',
    source: 'We did not reduce latency. We did not measure cache misses.',
    claim: 'We did not reduce latency and cache misses.',
    accept: false,
  },
  {
    id: 'avoid-also-starting',
    source:
      'I used to prefer early-stage companies, but I now avoid joining large companies and also starting an early-stage startup.',
    claim: 'I prefer early-stage companies.',
    accept: false,
    stages: ['early'],
  },
  {
    id: 'avoid-also-prefer-keep',
    source:
      'I used to prefer early-stage companies, but I now avoid joining large companies and also prefer early-stage companies.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'dur-pay-endash',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two more pay\u2013periods.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'client-os-keep',
    source: 'The client operating system did not crash so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'devs-employed-reject',
    source: 'Developers employed at Acme never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'client-operating-in-europe-reject',
    source: 'The client operating in Europe never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  ...(['dbops', 'sops'] as const).map((tech): ChatCase => ({
    id: `bound-${tech}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 ${tech} dropped connections.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
  ...(['shops', 'workshops', 'laptops'] as const).map((word): ChatCase => ({
    id: `plural-${word}`,
    source: `Latency did not rise so 2 ${word} increased throughput.`,
    claim: 'Increase throughput.',
    accept: true,
  })),
];

test('Round-97 checkedAnswer and HTTP enforce comma-or neutrals, cache misses, avoidance also, en-dash, agents, and ops', async () => {
  await assertStudioCases(cases);
});
