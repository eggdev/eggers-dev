import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const { allFields } = StudioChatTest;

const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...allFields(c), ...extra }] as const;

test('Round-71 chat grounding fixes VP heads, paren scopes, semi-modals, and O(N) tail chains', async () => {
  const repeated = `I reduced latency to 46 ms${' 46 ms'.repeat(4367)}${', my team'.repeat(4367)}.`;
  const tRep = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(repeated, [repeated])).toBe(false);
  expect(performance.now() - tRep).toBeLessThan(150);

  const tags = globalThis.Array.from({ length: 2000 }, (_, i) => `, tag${i}`).join('');
  const distinct = `I reduced latency to 46 ms${' 46 ms'.repeat(2000)}${tags}.`;
  const tDist = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(distinct, [distinct])).toBe(false);
  expect(performance.now() - tDist).toBeLessThan(150);

  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and automate workflows.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and debug pipelines.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBeta, 'Across 6 regions (at Beta Cloud!) my team and I cut tail p99 latency to 28 ms.'),
    rj(acmeBeta, 'Across 6 regions(! ?)my team and I cut tail p99 latency to 28 ms.'),
    rj(
      `${base} Track API latency — has to stay below 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is being kept below 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — needs to stay below 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live coding interviews.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and leave policies.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(acmeBeta, 'Across 6 regions (at Beta Cloud!) my team and I reduced latency to 46 ms.'),
    rj(acmeBeta, 'I cut tail p99 latency to 28 ms at Acme Cloud (vs 46 ms at Beta Cloud).'),
  ];

  const teamMsg = `I reduced latency to 46 ms${' 46 ms'.repeat(200)}${', my team'.repeat(200)}.`;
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
          expect(ms).toBeLessThan(80);
        }
      },
    },
  });
});
