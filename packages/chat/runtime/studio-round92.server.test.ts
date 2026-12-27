import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'so-many-sched',
    source: 'We never scheduled so many meetings productivity dropped.',
    claim: 'Productivity dropped.',
    accept: false,
  },
  {
    id: 'so-many-pub',
    source: 'I never contacted so many public companies recruiters were overwhelmed.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'so-that-lat',
    source: "I didn't design it so that latency increases.",
    claim: 'Increase latency.',
    accept: false,
  },
  {
    id: 'so-that-pub',
    source: 'I did not change jobs so that I prefer public companies.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'res-queue-large',
    source: 'The queue never grew so large requests dropped.',
    claim: 'Requests dropped.',
    accept: false,
  },
  {
    id: 'small-teams-tp',
    source: 'Latency did not rise so small teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'large-teams-tp',
    source: 'Latency did not rise so large teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'we-tp-that-day',
    source: 'Latency did not rise so we increased throughput that day.',
    claim: 'Increase throughput.',
    accept: true,
  },
  ...[
    'must not rise so slightly above 28 million dropped packets',
    'must not rise so slightly above 28 thousand dropped packets',
    'must not rise so slightly above 28 silently dropped packets',
    'must not rise so slightly above 28 accidentally dropped packets',
  ].map((clause, i): ChatCase => ({
    id: `bound-mod-${i}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 ${clause}.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
  ...[
    'starting the first full workweek of June',
    'starting the first two weeks of April',
    'starting the first financial quarter',
    'starting the first three business days of Q2',
  ].map((tail, i): ChatCase => ({
    id: `ord-mod-${i}`,
    source: `I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months ${tail}.`,
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  })),
  ...[
    'starting the fifth venture',
    'starting the first business venture',
    'starting the first two ventures',
  ].map((tail, i): ChatCase => ({
    id: `ord-ctrl-${i}`,
    source: `I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas ${tail}.`,
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  })),
];

test('Round-92 checkedAnswer and live HTTP enforce so-many, so-that, numeric modifiers, and temporal ordinals', async () => {
  await assertStudioCases(cases);
});
