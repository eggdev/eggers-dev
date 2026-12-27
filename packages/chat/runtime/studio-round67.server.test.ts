import { expect, test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const { allFields } = StudioChatTest;

const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...allFields(c), ...extra }] as const;

test('Round-67 chat grounding restores single-hyphen, paren dashes, restrictive modifiers, any-and-all, 4-slot labels, and fast pipe/colon HTTP', async () => {
  const rejectAll = [
    rj(acmeBeta, 'At Beta - my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta- my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta -my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta(—)my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta[—]my team and I cut latency to 28 ms.'),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions under any and all circumstances.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and work remotely.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      `${base} Track API latency — must stay ≤ ~ about an estimated 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and a mandatory office policy.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and mandatory overtime.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and accommodations for caregivers.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and required weekend shifts.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and work hours.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(acmeBeta, 'At Beta - my team and I reduced latency to 46 ms.'),
    rj(acmeBeta, 'At Beta(—)my team and I reduced latency to 46 ms.'),
  ];

  const pipeMsg = `Latency ${'|'.repeat(3950)}= 28 ms at Acme.`;
  const colonMsg = `Latency ${':'.repeat(3950)}= 28 ms at Acme.`;
  await assertStudioGrounding({
    rejectAll,
    allowAll,
    extraHttp: {
      reqs: [
        { mode: 'default', message: pipeMsg, claim: 'Latency 28 ms at Acme.', updates: {} },
        { mode: 'interview', message: colonMsg, claim: 'Latency 28 ms at Acme.', updates: {} },
      ],
      assertResponses: (responses) => {
        for (const { status, ms } of responses) {
          expect(status).toBe(200);
          expect(ms).toBeLessThan(25);
        }
      },
    },
  });
});
