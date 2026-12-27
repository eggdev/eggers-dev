import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const acmeBetaUs =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';

const makeSubsetGrid = (m: number) =>
  globalThis.Array.from({ length: m }, (_d, d) =>
    globalThis.Array.from(
      { length: m },
      (_s, s) => `Latency ${6000 + d} ms, platform, set${s}.`,
    ).join(' '),
  ).join(' ');
const makeRangeGrid = (m: number) =>
  globalThis.Array.from({ length: m }, (_d, d) =>
    globalThis.Array.from(
      { length: m },
      (_s, s) => `Latency from ${6000 + d} ms to 46 ms, platform, set${s}.`,
    ).join(' '),
  ).join(' ');

test('Round-76 chat enforces compound reversals, lifestyle continuations, employer parens, motion bounds, and grid scaling', async () => {
  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions and live wherever I want.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions and live whenever I can.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions and live however I like.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions and live two hundred miles away.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      acmeBeta,
      'My team (the Beta Cloud team) and I cut tail p99 latency to 28 ms.',
      StudioChatTest.allFields(
        'My team (the Beta Cloud team) and I cut tail p99 latency to 28 ms.',
      ),
    ],
    [
      acmeBeta,
      'My team (Beta Cloud release team) and I cut tail p99 latency to 28 ms.',
      StudioChatTest.allFields(
        'My team (Beta Cloud release team) and I cut tail p99 latency to 28 ms.',
      ),
    ],
    [
      acmeBetaUs,
      'My team (US, the Beta Cloud team) and I cut tail p99 latency to 28 ms.',
      StudioChatTest.allFields(
        'My team (US, the Beta Cloud team) and I cut tail p99 latency to 28 ms.',
      ),
    ],
    [
      'Reduce API latency and increase API throughput. Track API latency — must not rise to more than 28 ms.',
      'Increase API throughput and track API latency.',
      StudioChatTest.allFields('Increase API throughput and track API latency.'),
    ],
    [
      'Reduce API latency and increase API throughput. Track API latency — must not head above 28 ms.',
      'Increase API throughput and track API latency.',
      StudioChatTest.allFields('Increase API throughput and track API latency.'),
    ],
    [
      'I prefer remote work, but I avoid on site interviews.',
      'I prefer on-site interviews.',
      StudioChatTest.allFields('I prefer on-site interviews.'),
    ],
    [
      'I prefer remote work, but I avoid in office roles.',
      'I prefer in-office roles.',
      StudioChatTest.allFields('I prefer in-office roles.'),
    ],
    [
      'Increase API throughput and reduce API latency. Track API throughput — must not fall to less than 28 rps.',
      'Reduce API latency and track API throughput.',
      StudioChatTest.allFields('Reduce API latency and track API throughput.'),
    ],
  ];
  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'I avoid early stage companies.',
      'I avoid early-stage companies.',
      StudioChatTest.allFields('I avoid early-stage companies.'),
    ],
    [
      'I avoid full time roles.',
      'I avoid full-time roles.',
      StudioChatTest.allFields('I avoid full-time roles.'),
    ],
    [
      'I avoid long term contracts.',
      'I avoid long-term contracts.',
      StudioChatTest.allFields('I avoid long-term contracts.'),
    ],
    [
      'I avoid on site interviews.',
      'I avoid on-site interviews.',
      StudioChatTest.allFields('I avoid on-site interviews.'),
    ],
    [
      'I avoid in office roles.',
      'I avoid in-office roles.',
      StudioChatTest.allFields('I avoid in-office roles.'),
    ],
    [
      'I avoid high pressure jobs.',
      'I avoid high-pressure jobs.',
      StudioChatTest.allFields('I avoid high-pressure jobs.'),
    ],
    [
      'I avoid late stage companies.',
      'I avoid late-stage companies.',
      StudioChatTest.allFields('I avoid late-stage companies.'),
    ],
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live remotely\u2011proctored exams.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ],
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions and build and release logs.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ],
    [
      acmeBeta,
      'My team (on the Beta Cloud team) and I reduced latency to 46 ms.',
      StudioChatTest.allFields('My team (on the Beta Cloud team) and I reduced latency to 46 ms.'),
    ],
    [
      acmeBetaUs,
      'My team (US, on the Beta Cloud team) and I reduced latency to 46 ms.',
      StudioChatTest.allFields(
        'My team (US, on the Beta Cloud team) and I reduced latency to 46 ms.',
      ),
    ],
  ];

  const cand = globalThis.Array.from(
    { length: 40 },
    (_d, d) => `Latency ${6000 + d} ms, platform.`,
  ).join(' ');
  expect(StudioMetricGrounding.hasChatMetricMismatch(cand, [makeSubsetGrid(40)])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(cand, [makeRangeGrid(40)])).toBe(false);

  await assertStudioGrounding({ rejectAll, allowAll });
});
