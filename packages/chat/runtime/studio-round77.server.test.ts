import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioCases } from '@repo/chat/testing/assert-studio-cases';
import type { ChatCase } from '@repo/chat/testing/studio-chat';

const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const acmeBetaUs =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'on-site',
    source: 'I prefer on site interviews but avoid off site interviews.',
    claim: 'I prefer on-site interviews.',
    accept: true,
  },
  {
    id: 'off-site-rev',
    source: 'I avoid on site interviews but prefer off-site interviews.',
    claim: 'I prefer on site interviews.',
    accept: false,
  },
  {
    id: 'in-office',
    source: 'I prefer in office interviews but avoid out of office interviews.',
    claim: 'I prefer in-office interviews.',
    accept: true,
  },
  {
    id: 'out-office-rev',
    source: 'I avoid in office interviews but prefer out-of-office interviews.',
    claim: 'I prefer in office interviews.',
    accept: false,
  },
  {
    id: 'on-call-rev',
    source: 'I avoid on call interviews but prefer off-call interviews.',
    claim: 'I prefer on call interviews.',
    accept: false,
  },
  {
    id: 'up-front-rev',
    source: 'I avoid up front interviews but prefer out front interviews.',
    claim: 'I prefer up front interviews.',
    accept: false,
  },
  {
    id: 'avoid-swap',
    source: 'I avoid off-site interviews.',
    claim: 'I avoid on-site interviews.',
    accept: false,
  },
  {
    id: 'live-full-wherever',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live full time wherever I like.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-part-u2011',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live part\u2011time wherever I like.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-alone-however',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live alone however I like.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-approx-200',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live about two hundred miles away.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-however-long',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live however\u2011long interviews.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'build-rel-auto',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and build and release automation.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'build-rel-dash',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and build and release dashboards.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'build-rel-notes',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and build and release notes.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'paren-team-at-beta',
    source: acmeBeta,
    claim: 'My team (the team at Beta Cloud) and I cut tail p99 latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-rel-team',
    source: acmeBeta,
    claim: 'My team (the Beta Cloud Release Team) and I reduced latency to 46 ms.',
    accept: true,
  },
  {
    id: 'paren-design-build',
    source: acmeBeta,
    claim: 'My team (the Beta Cloud design & build team) and I cut tail p99 latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-in-us',
    source: acmeBetaUs,
    claim: 'My team (the Beta Cloud team in US) and I cut tail p99 latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-comma-aside',
    source: acmeBeta,
    claim: 'My team (Beta Cloud, release team) and I reduced latency to 46 ms.',
    accept: true,
  },
  {
    id: 'rise-excess',
    source:
      'Reduce API latency and increase API throughput. Track API latency — must not rise to in excess of 28 ms.',
    claim: 'Increase API throughput and track API latency.',
    accept: false,
  },
  {
    id: 'rise-just-over',
    source:
      'Reduce API latency and increase API throughput. Track API latency — must not rise to just over 28 ms.',
    claim: 'Increase API throughput and track API latency.',
    accept: false,
  },
  {
    id: 'rise-value-above',
    source:
      'Reduce API latency and increase API throughput. Track API latency must not rise to a value above 28 ms.',
    claim: 'Increase API throughput and track API latency.',
    accept: false,
  },
  {
    id: 'fall-well-below',
    source:
      'Increase API throughput and reduce API latency. Track API throughput must not fall to well below 28 rps.',
    claim: 'Reduce API latency and track API throughput.',
    accept: false,
  },
];

test('Round-77 chat checkedAnswer and HTTP enforce compound polarity, parens, lifestyle, and bounds', async () => {
  await assertStudioCases(cases);
});

test('Round-77 chat metric matching handles reuse17 and distinct17 linearly', () => {
  const big = globalThis.Array.from({ length: 40 }, (_x, i) => `ctx${i}`).join(', ');
  const reuse17 = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from({ length: 20 }, (_s, s) => {
      const vals = globalThis.Array.from({ length: 17 }, () => `${6000 + d} ms`).join(' ');
      return `Latency ${vals}, ${big}, set${s}.`;
    }).join(' '),
  ).join(' ');
  const cand = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from({ length: 20 }, (_s, s) => `Latency ${6000 + d} ms, set${s}.`).join(' '),
  ).join(' ');
  expect(StudioMetricGrounding.hasChatMetricMismatch(cand, [reuse17])).toBe(false);
  const d17Src = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from({ length: 20 }, (_s, s) => {
      const vals = globalThis.Array.from({ length: 17 }, (_i, i) => `${6000 + 18 * d + i} ms`).join(
        ' ',
      );
      return `Latency ${vals}, ${big}, set${s}.`;
    }).join(' '),
  ).join(' ');
  const d17A = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from({ length: 20 }, (_s, s) => `Latency ${6000 + 18 * d} ms, set${s}.`).join(
      ' ',
    ),
  ).join(' ');
  const d17B = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from(
      { length: 16 },
      (_i, i) => `Latency ${6000 + 18 * d + i + 1} ms, set0.`,
    ).join(' '),
  ).join(' ');
  const d17Cand = `${d17A} ${d17B}`;
  expect(StudioMetricGrounding.hasChatMetricMismatch(d17Cand, [d17Src])).toBe(false);
});
