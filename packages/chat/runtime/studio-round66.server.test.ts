import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;

test('Round-66 chat grounding closes universal tails, approx chains, never exceed, compound ops, and hyphen scaling', async () => {
  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions for any reason or circumstance.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and work remotely.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj('Latency ≤ about an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj(
      `${base} Track API latency — must never exceed 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj('Latency must never exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj('Latency never exceeds 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj('Latency never exceeds 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('It never exceeds expectations.', 'It exceeds expectations.'),
    rj(acmeBeta, 'At Beta≠%?my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta--?my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta≠?my team and I cut latency to 28 ms.'),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed or ever granted for caregivers.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'Latency ≤ about an estimated 28 ms at Acme.',
      'Latency ≤ about an estimated 28 ms at Acme.',
    ),
    rj('Latency never exceeds 28 ms at Acme.', 'Latency <= 28 ms at Acme.'),
    rj('Latency must never exceed 28 ms at Acme.', 'Latency <= 28 ms at Acme.'),
    rj('Latency is never more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'),
    rj(acmeBeta, 'At Beta≠%?my team and I reduced latency to 46 ms.'),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });

  for (const size of [49_152, 65_536]) {
    const hyphClaim = `At Beta${'-'.repeat(size)}my team and I cut latency to 28 ms.`;
    const t0 = performance.now();
    expect(StudioMetricGrounding.hasChatMetricMismatch(hyphClaim, [acmeBeta])).toBe(true);
    expect(performance.now() - t0).toBeLessThan(15);
  }
  const parenHyphen = `At Beta${'('.repeat(16_384)}${'-'.repeat(32_768)}${')'.repeat(16_384)}my team and I cut latency to 28 ms.`;
  const tParen = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(parenHyphen, [acmeBeta])).toBe(true);
  expect(performance.now() - tParen).toBeLessThan(20);
});
