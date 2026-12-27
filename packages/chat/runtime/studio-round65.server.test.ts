import { expect, test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';
import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';

const acmeBeta = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;
const tok = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

test('Round-65 chat grounding closes modal exceed, estimated bounds, exclusions, currency, !=%?, and O(N) em-dash labels', async () => {
  const rejectAll = [
    rj('Latency must not exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj('Latency should not exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj('Latency will not exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj('Latency may not exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj('Latency cannot exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj("Latency won't exceed 28 ms at Acme.", 'Latency > 28 ms at Acme.'),
    rj('Latency is at most an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency is over an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency is greater than an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency is less than an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Margin ≤ negative $ 12 at Acme.', 'Margin ≥ negative $ 12 at Acme.'),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions to ever be made.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions ever allowed or ever granted.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBeta, 'At Beta!=%?my team and I cut latency to 28 ms.'),
    rj(
      `${base} Track API latency — approximately equal to 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — does not exceed 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj('Latency must not exceed 28 ms at Acme.', 'Latency <= 28 ms at Acme.'),
    rj('Latency is at most an estimated 28 ms at Acme.', 'Latency ≲ 28 ms at Acme.'),
    rj('Margin ≤ negative $ 12 at Acme.', 'Margin <= -$12 at Acme.'),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed or ever granted for caregivers.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });

  const dashSrc = `Reduce API latency. ${'— '.repeat(16_384)}28 ms.`;
  const t0 = performance.now();
  expect(hasDirectionConflict('Reduce API latency.', [dashSrc], tok)).toBe(false);
  expect(performance.now() - t0).toBeLessThan(80);
});
