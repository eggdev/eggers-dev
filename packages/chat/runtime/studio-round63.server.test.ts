import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBeta = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;

test('Round-63 chat grounding closes exclusions, Unicode minus, verbal bounds, ops, labels, verbs, copulars, and O(N) matching', async () => {
  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions allowed.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions granted.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies without exceptions allowed.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions allowed under any circumstances.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at all times.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any point in time.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj('Margin ≤−12% at Acme.', 'Margin ≥−12% at Acme.'),
    rj('Margin ≢−$12 at Acme.', 'Margin ≥−$12 at Acme.'),
    rj('Margin ≲−12% at Acme.', 'Margin ≥−12% at Acme.'),
    rj('Latency greater than 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency approx. 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency plus-minus 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency plus or minus 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency about 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency is not more than 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj(acmeBeta, 'At Beta@==my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta!===my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta??==my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta???==my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta!!!==my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta**==my team and I cut latency to 28 ms.'),
    rj(`${base} Track API latency — ≲ 28 ms.`, 'Increase API throughput and track API latency.'),
    rj(`${base} Track API latency — ≳ 28 ms.`, 'Increase API throughput and track API latency.'),
    rj(`${base} Track API latency — ≡ 28 ms.`, 'Increase API throughput and track API latency.'),
    rj(`${base} Track API latency — ∓ 28 ms.`, 'Increase API throughput and track API latency.'),
    rj(
      `${base} Track API latency — within 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(`${base} Record API latency.`, 'Increase API throughput and record API latency.'),
    rj(`${base} Monitor API latency.`, 'Increase API throughput and monitor API latency.'),
    rj(`${base} Test API latency.`, 'Increase API throughput and test API latency.'),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any time zone.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj('Latency greater than 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj('Latency approx. 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency plus or minus 28 ms at Acme.', 'Latency ± 28 ms at Acme.'),
    rj('Latency is not more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'),
    rj('Latency was not more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'),
    rj('Latency is not less than 28 ms at Acme.', 'Latency >= 28 ms at Acme.'),
    rj(
      `${base} I monitor API throughput and trace API latency.`,
      'Increase API throughput and trace API latency.',
    ),
    rj(
      `${base} I monitor API throughput and log API latency.`,
      'Increase API throughput and log API latency.',
    ),
    rj(
      `${base} I monitor API throughput and randomise API latency.`,
      'Increase API throughput and randomise API latency.',
    ),
    rj(
      `${base} I monitor API throughput and authorise API latency.`,
      'Increase API throughput and authorise API latency.',
    ),
    rj(
      `${base} I monitor API throughput and beautify API latency.`,
      'Increase API throughput and beautify API latency.',
    ),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });

  const rep = 'Latency 1 ms. Latency 2 ms. '.repeat(1170);
  const t0 = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch('Latency 1 ms, 2 ms.', [rep])).toBe(true);
  expect(performance.now() - t0).toBeLessThan(60);
});
