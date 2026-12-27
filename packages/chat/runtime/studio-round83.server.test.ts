import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'live-overseas-every-sixth-week',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas every sixth week.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-overseas-six-months-minimum',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months minimum.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-overseas-two-weekends',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two weekends.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-overseas-six-months-nonstop',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months nonstop.',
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
    id: 'live-on-site-two-hours-of-demos',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site two hours of demos.',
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
    id: 'motion-a-tiny-bit-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or a tiny bit above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-a-small-amount-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or a small amount above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-just-a-tiny-bit-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or just a tiny bit above 28 ms.',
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

test('Round-83 checkedAnswer and live HTTP enforce durations, duration-of-NP positives, and degree bounds', async () => {
  await assertStudioCases(cases);
});
