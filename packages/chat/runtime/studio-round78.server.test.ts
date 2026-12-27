import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const acmeBeta = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'live-on-site-full-time',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live on site full time.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-hyphenated-on-site-full-time',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live on-site full-time.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-twenty-one-u2011',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live about twenty\u2011one miles away.',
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
    id: 'paren-from-beta',
    source: acmeBeta,
    claim: 'My team (the team from Beta) and I cut latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-inside-beta',
    source: acmeBeta,
    claim: 'My team (the team inside Beta) and I cut latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-from-acme',
    source: acmeBeta,
    claim: 'My team (the team from Acme) and I cut latency to 28 ms.',
    accept: true,
  },
  {
    id: 'motion-value-exceeding',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to a value exceeding 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-value-of-over',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to a value of over 28 ms.',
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

test('Round-78 checkedAnswer and live HTTP enforce polarity, paren scopes, and motion bounds', async () => {
  await assertStudioCases(cases);
});

test('Round-78 chat shared large extraTail stays fast and accurate with interned dedup IDs', () => {
  const n = 1000;
  const vals = globalThis.Array.from({ length: n }, (_x, i) => `${6000 + i} ms`).join(' ');
  const shared = globalThis.Array.from({ length: n }, (_x, i) => `tailstem${i}`).join(', ');
  const src = `Latency ${vals}, ${shared}.`;
  const candNoExtra = globalThis.Array.from(
    { length: n },
    (_x, i) => `Latency ${6000 + i} ms.`,
  ).join(' ');
  const candWithExtra = globalThis.Array.from(
    { length: n },
    (_x, i) => `Latency ${6000 + i} ms, tailstem${i}.`,
  ).join(' ');
  const candSharedExtra = `Latency ${vals}, ${shared}.`;
  const candBad = `Latency ${6000 + n + 99} ms, tailstem0.`;
  expect(StudioMetricGrounding.hasChatMetricMismatch(candNoExtra, [src])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candWithExtra, [src])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candSharedExtra, [src])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candBad, [src])).toBe(true);
});
