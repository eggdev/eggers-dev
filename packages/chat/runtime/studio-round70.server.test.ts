import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const { allFields } = StudioChatTest;

const simpleBeta = 'My team and I reduced latency to 46 ms across 6 regions at Beta.';
const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...allFields(c), ...extra }] as const;

test('Round-70 chat grounding closes VP splits, [?]/(!?), always kept, and O(N) my-team scaling', async () => {
  const tPure = performance.now();
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('I reduced latency to 46 ms.', [
      `I reduced latency to 46 ms${', my team'.repeat(7278)}.`,
    ]),
  ).toBe(false);
  expect(performance.now() - tPure).toBeLessThan(80);

  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and worked from home.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and managed my own business.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBeta, 'Across 6 regions(!?)my team and I cut tail p99 latency to 28 ms.'),
    rj(
      `${base} Track API latency — must always be kept strictly below 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and leave policies.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and commute requirements.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(simpleBeta, 'Across 6 regions[?]my team and I reduced latency to 46 ms.'),
    rj(acmeBeta, 'Across 6 regions[?]my team and I reduced latency to 46 ms.'),
    rj(acmeBeta, 'Across 6 regions(!?)my team and I reduced latency to 46 ms.'),
  ];

  const teamMsg = `I reduced latency to 46 ms${', my team'.repeat(400)}.`;
  await assertStudioGrounding({
    rejectAll,
    allowAll,
    extraHttp: {
      reqs: [
        { mode: 'default', message: teamMsg, claim: 'I reduced latency to 46 ms.', updates: {} },
        { mode: 'interview', message: teamMsg, claim: 'I reduced latency to 46 ms.', updates: {} },
      ],
      assertResponses: (responses) => {
        for (const { status, ms } of responses) {
          expect(status).toBe(200);
          expect(ms).toBeLessThan(60);
        }
      },
    },
  });
});
