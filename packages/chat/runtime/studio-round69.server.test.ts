import { test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const simpleBeta = 'My team and I reduced latency to 46 ms across 6 regions at Beta.';
const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;

test('Round-69 chat grounding closes VP splits, preserves 46ms (;), rejects (!)/(?)/( . ), and vetoes strictly below', async () => {
  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and write code for myself.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBeta, 'Across 6 regions(;)my team and I cut tail p99 latency to 28 ms.'),
    rj(acmeBeta, 'At Beta(!)my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta(?)my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta( . )my team and I cut latency to 28 ms.'),
    rj(
      `${base} Track API latency — must be kept strictly below 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and design guidelines.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and managed deployments.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(simpleBeta, 'Across 6 regions(;)my team and I reduced latency to 46 ms.'),
    rj(acmeBeta, 'Across 6 regions(;)my team and I reduced latency to 46 ms.'),
    rj(acmeBeta, 'At Beta(!)my team and I reduced latency to 46 ms.'),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
