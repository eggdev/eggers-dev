import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBeta = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;

test('Round-64 chat grounding closes approx bounds, currency signs, exclusions, operators, labels, and O(N) pruning', async () => {
  const rejectAll = [
    rj('Latency is not more than about 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency is not more than about 28 ms at Acme.', 'Latency is about 28 ms at Acme.'),
    rj(
      'Latency is not more than about 28 ms at Acme.',
      'Latency is not less than about 28 ms at Acme.',
    ),
    rj(
      'Latency is not less than approximately 28 ms at Acme.',
      'Latency is less than about 28 ms at Acme.',
    ),
    rj('Latency is greater than or equal to 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency exceeds 28 ms at Acme.', 'Latency = 28 ms at Acme.'),
    rj("Latency doesn't exceed 28 ms at Acme.", 'Latency 28 ms at Acme.'),
    rj('Latency is less than or equal to about 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency is greater than or equal to roughly 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency is approximately equal to 28 ms at Acme.', 'Latency is 28 ms at Acme.'),
    rj('Latency is estimated at 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency greater than: 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Margin ≤−$ 12 at Acme.', 'Margin ≥−$ 12 at Acme.'),
    rj('Margin ≤− $ 12 at Acme.', 'Margin ≥− $ 12 at Acme.'),
    rj('Margin ≤−$\u00A012 at Acme.', 'Margin ≥−$\u00A012 at Acme.'),
    rj('Margin ≤−€ 12 at Acme.', 'Margin ≥−€ 12 at Acme.'),
    rj('Margin ≳−12% at Acme.', 'Margin ≥−12% at Acme.'),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions ever allowed.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions whatsoever allowed.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions to be made.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions to be ever made.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies without any exceptions being made.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBeta, 'At Beta?!=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta?!==my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta@!=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta!==!my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta!@==my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta===!my team and I cut latency to 28 ms.'),
    rj(`${base} Track API latency — : ≲ 28 ms.`, 'Increase API throughput and track API latency.'),
    rj(
      `${base} Track API latency — approx. 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — plus or minus 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — plus-minus 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — plus/minus 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is greater than or equal to 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj('Latency is not more than about 28 ms at Acme.', 'Latency <= ~ 28 ms at Acme.'),
    rj("Latency doesn't exceed 28 ms at Acme.", 'Latency <= 28 ms at Acme.'),
    rj('Latency is greater than or equal to 28 ms at Acme.', 'Latency >= 28 ms at Acme.'),
    rj('Latency exceeds 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj('Latency is approximately equal to 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Margin ≤−$ 12 at Acme.', 'Margin <= -$12 at Acme.'),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed for caregivers.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });

  let extra = '';
  for (let i = 0; extra.length < 32_768; i += 1) {
    extra += `Latency 1 ms, ${10_000 + i} ms. Latency 2 ms, ${20_000 + i} ms. `;
  }
  const t0 = performance.now();
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency 1 ms, 2 ms.', [extra.slice(0, 32_768)]),
  ).toBe(true);
  expect(performance.now() - t0).toBeLessThan(120);
});
