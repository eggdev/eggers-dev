import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'six-months-calendar-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months of each calendar year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'six-months-fiscal-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months of each fiscal year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'every-day-of-july',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas every day of July.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'six-months-of-2026',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months of 2026.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'every-weekend-of-june',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas every weekend of June.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'every-week-of-q1',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas every week of Q1.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'six-months-this-calendar-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months of this calendar year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-on-site-three-days-of-workshops',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site three days of workshops.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-on-site-every-day-of-workshops',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site every day of workshops.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-on-site-half-a-day-of-workshops',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site half a day of workshops.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'motion-very-small-amount',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or a very small amount above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-even-just-tiny-bit',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or even just a tiny bit above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-even-just-very-small-amount-higher',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or even just a very small amount higher than 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-verify-control',
    source:
      'Reduce latency. Increase throughput and track latency \u2014 must not rise to or verify 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: true,
  },
];

test('Round-84 checkedAnswer and live HTTP enforce calendar-date durations, NP positives, and compound degree bounds', async () => {
  await assertStudioCases(cases);
});
