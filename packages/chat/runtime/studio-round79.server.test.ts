import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'live-off-grid-year-round',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live off-grid year round.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-most-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad most of the year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-here-all-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live here all year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-on-site-demos-keep',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'paren-beta-group',
    source: 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta Group.',
    claim: 'My team (the team from Beta Group) and I cut latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-beta-systems',
    source: 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta Systems.',
    claim: 'My team (the team from Beta Systems) and I cut latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-acme-keep',
    source: 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta Group.',
    claim: 'My team (the team from Acme) and I cut latency to 28 ms.',
    accept: true,
  },
  {
    id: 'motion-or-exceed',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or exceed 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-max-of',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to a maximum of 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-would-exceed',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to a value that would exceed 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-neutral-keep',
    source: 'Reduce latency. Increase throughput and track latency.',
    claim: 'Increase throughput and track latency.',
    accept: true,
  },
];

test('Round-79 checkedAnswer and live HTTP enforce live durations, employer names, and bounds', async () => {
  await assertStudioCases(cases);
});

test('Round-79 chat shared extraTail candWithExtra and two-group sources stay fast and accurate', () => {
  const n = 1000;
  const vals = globalThis.Array.from({ length: n }, (_x, i) => `${6000 + i} ms`).join(' ');
  const shared = globalThis.Array.from({ length: n }, (_x, i) => `tailstem${i}`).join(', ');
  const src1 = `Latency ${vals}, ${shared}.`;
  const src2 = `Throughput ${vals}, ${shared}.`;
  const candWithExtra = globalThis.Array.from(
    { length: n },
    (_x, i) => `Latency ${6000 + i} ms, tailstem${i}.`,
  ).join(' ');
  const candBad = `Latency ${6000 + n + 99} ms, tailstem0.`;
  expect(StudioMetricGrounding.hasChatMetricMismatch(candWithExtra, [src1])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candWithExtra, [src1, src2])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candBad, [src1, src2])).toBe(true);
});
