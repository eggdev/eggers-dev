import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'deg-careless',
    source: 'I have never been so careless as to increase latency.',
    claim: 'Increase latency.',
    accept: false,
  },
  {
    id: 'deg-desperate',
    source: 'I have never been so desperate as to work for public companies.',
    claim: 'I work for public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'deg-overloaded',
    source: "I don't want to be so overloaded I work weekends.",
    claim: 'I work weekends.',
    accept: false,
  },
  {
    id: 'deg-reckless',
    source: "I wasn't so reckless as to increase latency.",
    claim: 'Increase latency.',
    accept: false,
  },
  {
    id: 'deg-servers-hard',
    source: 'We never pushed the servers so hard they crashed.',
    claim: 'They crashed.',
    accept: false,
  },
  {
    id: 'deg-cap-low',
    source: 'We never set the cap so low the service failed.',
    claim: 'The service failed.',
    accept: false,
  },
  {
    id: 'deg-many-engineers',
    source: "We didn't hire so many engineers budgets exploded.",
    claim: 'Budgets exploded.',
    accept: false,
  },
  {
    id: 'causal-many-teams-tp',
    source: 'Latency did not rise so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'causal-many-teams-lat',
    source: 'Latency did not rise so many teams increased throughput.',
    claim: 'Increase latency.',
    accept: false,
  },
  {
    id: 'causal-consistently-2-teams-tp',
    source: 'Latency did not rise so consistently more than 2 teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  ...[
    'starting the first business day of April',
    'starting the first working day of April',
    'starting the first full week of June',
    'starting the final trading day of March',
    'starting the last business day of May',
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
    'starting the next business',
    'starting 5 ventures',
    'starting the first half marathon',
  ].map((tail, i): ChatCase => ({
    id: `ord-ctrl-${i}`,
    source: `I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas ${tail}.`,
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  })),
];

test('Round-91 checkedAnswer and live HTTP enforce degree-so guards, causal so, and modified ordinal dates', async () => {
  await assertStudioCases(cases);
});
