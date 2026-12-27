import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'live-overseas-half-a-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas half a year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-off-grid-half-a-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live off-grid half a year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-overseas-six-months',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-off-grid-six-months-stretch',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live off-grid six months at a stretch.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-overseas-every-second-week',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas every second week.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-overseas-every-third-month',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas every third month.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-on-site-three-day-workshops',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site three day workshops.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-overseas-demos',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-remotely-hosted-demos',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live remotely hosted demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'motion-somewhat-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or somewhat above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-a-little-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or a little above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-a-bit-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or a bit above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
];

test('Round-82 checkedAnswer and live HTTP enforce durations, relative periods, NPs, and degree bounds', async () => {
  await assertStudioCases(cases);
});
