import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'three-days-july-conf',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site three days of the July conference.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'three-days-july-workshops',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site three days of July workshops.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'three-days-2026-workshops',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site three days of 2026 workshops.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'three-days-next-years-conf',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site three days of next year\u2019s conference.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'every-day-july-conf',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site every day of the July conference.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'half-each-fiscal-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas half of each fiscal year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'every-day-next-six-months',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas every day of the next six months.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'every-day-july-2026',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas every day of July 2026.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'motion-only-tiny-bit-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or only a tiny bit above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-ever-so-slightly-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or ever so slightly above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-just-ever-so-slightly-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or just ever so slightly above 28 ms.',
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

test('Round-85 checkedAnswer and live HTTP keep calendar NPs, reject fiscal/next durations, and catch ever-so bounds', async () => {
  await assertStudioCases(cases);
});
