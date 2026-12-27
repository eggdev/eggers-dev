import { test } from 'bun:test';

import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'live-remotely-hosted-demos',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live remotely hosted demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-onsite-after-hours-demos',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site after-hours demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-onsite-after-hours-u2010',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on\u2010site after\u2010hours demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-onsite-after-hours-u2011',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on\u2011site after\u2011hours demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-off-grid-five-days-each-week',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live off-grid five days each week.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-six-months-of-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad six months of the year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'paren-beta-cloud-nbh',
    source:
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta\u2011Cloud Group.',
    claim: 'My team (the team from Beta\u2011Cloud Group) and I cut latency to 28 ms.',
    accept: false,
  },
  {
    id: 'motion-to-or-greater-than',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or greater than 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-equal-to-or-greater-than',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise equal to or greater than 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
];

test('Round-80 checkedAnswer and live HTTP enforce live NPs, durations, employer hyphens, and bounds', async () => {
  await assertStudioCases(cases);
});
