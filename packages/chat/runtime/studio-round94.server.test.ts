import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'neg-swap-red-tp',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not reduce throughput.',
    accept: false,
  },
  {
    id: 'neg-swap-inc-lat',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not increase latency.',
    accept: false,
  },
  {
    id: 'neg-keep-red-lat',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not reduce latency.',
    accept: true,
  },
  {
    id: 'res-reached-high',
    source: 'Latency never reached levels so high requests failed.',
    claim: 'Requests failed.',
    accept: false,
  },
  {
    id: 'res-rocketed-high',
    source: 'Latency never rocketed so high requests failed.',
    claim: 'Requests failed.',
    accept: false,
  },
  {
    id: 'so-many-spike',
    source: 'Latency did not spike so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-many-crash-inanim',
    source: 'The servers did not crash so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-many-fail-inanim',
    source: 'The deployment did not fail so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-many-we-crash',
    source: 'We never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'startup-monday-keep-early',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas starting the first startup Monday.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'avoid-starting-startup',
    source: 'I prefer early-stage companies, and I avoid starting a startup.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
    acceptStages: false,
  },
  {
    id: 'standalone-startup-monday',
    source:
      'I avoid all companies with no exceptions and live overseas starting the first startup Monday.',
    claim: 'I prefer early-stage companies.',
    accept: false,
    stages: ['early'],
  },
  {
    id: 'or-even-spike',
    source: 'Latency did not rise or even spike so 2 engineers reduced latency.',
    claim: 'Reduce latency.',
    accept: true,
  },
  {
    id: 'not-only-reduce-lat',
    source: 'We not only reduced latency but also increased throughput.',
    claim: 'Reduce latency.',
    accept: true,
  },
  {
    id: 'dur-pay-cycles',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two pay cycles.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'dur-billing-periods',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two billing periods.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'dur-monthly-billing',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two monthly billing cycles.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  ...['hdfs', 'nodejs', 'rdbms', 'cors'].map((tech): ChatCase => ({
    id: `bound-${tech}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 ${tech} dropped connections.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
];

test('Round-94 checkedAnswer and live HTTP enforce negated swaps, startup Monday early stage, not-only, durations, and tech acronyms', async () => {
  await assertStudioCases(cases);
});
