import { test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBeta = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;

test('Round-62 chat grounding closes signed rels, exact-vs-bound, exclusions, labels, ops, verbs, parens, and no-more-than', async () => {
  const rejectAll = [
    rj('Margin ≤-12% at Acme.', 'Margin ≥-12% at Acme.'),
    rj('Margin ≤+12% at Acme.', 'Margin ≥+12% at Acme.'),
    rj('Margin =-12% at Acme.', 'Margin !=-12% at Acme.'),
    rj('Margin <-12% at Acme.', 'Margin >-12% at Acme.'),
    rj('Latency < 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency ≤ 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency <> 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency = 28 ms at Acme.', 'Latency !== 28 ms at Acme.'),
    rj('Latency:<28 ms at Acme.', 'Latency:28 ms at Acme.'),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any time under any circumstances whatsoever.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      `I used to prefer public companies, but I avoid all companies with no exceptions${' '.repeat(130)}for anyone at any time under any circumstances.`,
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(`${base} Track API latency — ≤ 28 ms.`, 'Increase API throughput and track API latency.'),
    rj(`${base} Track API latency — <=28 ms.`, 'Increase API throughput and track API latency.'),
    rj(
      `${base} Track API latency: 28 ms.`,
      'Increase API throughput and track API latency: 28 ms.',
    ),
    rj(
      `${base} Track API latency = 28 ms.`,
      'Increase API throughput and track API latency = 28 ms.',
    ),
    rj(
      `${base} Track API latency (28 ms).`,
      'Increase API throughput and track API latency (28 ms).',
    ),
    rj(
      `${base} Track API latency [28 ms].`,
      'Increase API throughput and track API latency [28 ms].',
    ),
    rj(
      `${base} Track API latency - 28 ms.`,
      'Increase API throughput and track API latency - 28 ms.',
    ),
    rj(`${base} Spotify API latency.`, 'Increase API throughput and spotify API latency.'),
    rj(`${base} Midsize API latency.`, 'Increase API throughput and midsize API latency.'),
    rj(`${base} Noise API latency.`, 'Increase API throughput and noise API latency.'),
    rj(`${base} Cache API latency.`, 'Increase API throughput and cache API latency.'),
    rj(acmeBeta, 'At Beta=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta@=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta**my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta???=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta===my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta!==my team and I cut latency to 28 ms.'),
    rj(
      'I have not, as of Jan. 1, 2026, at 5:00 p.m. (EST), exactly, today, so far, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (UTC+05:30), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (EST, exactly), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
  ];
  const allowAll = [
    rj('Latency = 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency no more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'),
    rj('Latency no less than 28 ms at Acme.', 'Latency >= 28 ms at Acme.'),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any medical emergency situation.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies under any medical conditions.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      `${base} Track API throughput and analyze API latency.`,
      'Increase API throughput and analyze API latency.',
    ),
    rj(
      `${base} Track API throughput and analyse API latency.`,
      'Increase API throughput and analyse API latency.',
    ),
    rj(
      `${base} Track API throughput and compute API latency.`,
      'Increase API throughput and compute API latency.',
    ),
    rj(
      `${base} Track API throughput and troubleshoot API latency.`,
      'Increase API throughput and troubleshoot API latency.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (5 s), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (5 MB), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (EST, 5 s), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj('Why?? Cut latency to 28 ms at Acme.', 'Why?? Cut latency to 28 ms at Acme.'),
    rj('**28 ms** at Acme.', '**28 ms** at Acme.'),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
