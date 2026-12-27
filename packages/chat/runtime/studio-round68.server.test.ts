import { test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;

test('Round-68 chat grounding closes VP continuations, (;), passive bound verbs, and 5-slot comparators', async () => {
  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and run my own business.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and design software.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and contribute to open source.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and plan to remain self-employed.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBeta, 'At Beta(;)my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta[;]my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta()my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'Across 6 regions(;)my team and I cut tail p99 latency to 28 ms.'),
    rj(
      `${base} Track API latency — must be kept below 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — must stay ≤ ~ roughly about an estimated 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and design reviews.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and plan restrictions.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(acmeBeta, 'At Beta(;)my team and I reduced latency to 46 ms.'),
    rj(acmeBeta, 'Cut latency to 28 ms; at Beta, reduced latency to 46 ms.'),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
