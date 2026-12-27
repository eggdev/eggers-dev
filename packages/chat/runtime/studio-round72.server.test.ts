import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaWhile =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, while I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;

test('Round-72 chat grounding fixes run/live heads, paren asides, negated semi-modals, and O(N) distinct indexing', async () => {
  const nums = globalThis.Array.from({ length: 1200 }, (_, i) => ` ${10 + i} ms`).join('');
  const tags = globalThis.Array.from({ length: 1200 }, (_, i) => `, tag${i}`).join('');
  const full = `I reduced latency to${nums}${tags}.`;
  const tShort = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch('I reduced latency to 10 ms.', [full])).toBe(
    false,
  );
  expect(performance.now() - tShort).toBeLessThan(80);
  const tFull = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(full, [full])).toBe(false);
  expect(performance.now() - tFull).toBeLessThan(100);

  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and run tests.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      acmeBetaWhile,
      'Across 6 regions (at Beta Cloud, while on the build team), my team and I cut tail p99 latency to 28 ms.',
    ),
    rj(
      `${base} Track API latency — ought not to go above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required not to exceed 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live tests.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live coding interviews.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      acmeBetaWhile,
      'Across 6 regions (at Beta Cloud, while on the build team), my team and I reduced latency to 46 ms.',
    ),
    rj(acmeBetaWhile, 'I cut tail p99 latency to 28 ms at Acme Cloud (vs 46 ms at Beta Cloud).'),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
