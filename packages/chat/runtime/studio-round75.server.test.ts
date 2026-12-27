import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaAnd =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const acmeBetaUsAnd =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';
const acmeBetaUsWhile =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, while I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;
const makeRangeDist = (n: number) =>
  globalThis.Array.from(
    { length: n },
    (_, i) => `Latency from ${5000 + i} ms to 46 ms, platform, tag${i}.`,
  ).join(' ');
const makeDistinctSubset = (n: number) =>
  globalThis.Array.from({ length: n }, (_, i) => `Latency ${5000 + i} ms, platform, tag${i}.`).join(
    ' ',
  );

test('Round-75 chat grounding enforces lifestyle, compounds, scopes, negation, stem parity, and distinct-digit scaling', async () => {
  for (const sample of [makeRangeDist(400), makeDistinctSubset(400)]) {
    const t0 = performance.now();
    expect(StudioMetricGrounding.hasChatMetricMismatch(sample, [sample])).toBe(false);
    expect(performance.now() - t0).toBeLessThan(200);
  }
  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and live full-time abroad.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and live thirteen minutes from work.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and live rent free.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBetaUsAnd, 'My team (US, Beta Cloud) and I cut tail p99 latency to 28 ms.'),
    rj(acmeBetaUsWhile, 'My team (US; Beta Cloud) and I cut tail p99 latency to 28 ms.'),
    rj(
      acmeBetaAnd,
      'At Beta Cloud (on the release team), my team and I cut tail p99 latency to 28 ms.',
    ),
    rj(
      `${base} Track API latency — must not rise past 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — must not go past 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to not be allowed to rise above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — must not end up above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live solo interviews.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live early demos.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and build server failures.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and build logs.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(acmeBetaUsAnd, 'My team (US, Beta Cloud) and I reduced latency to 46 ms.'),
    rj(acmeBetaAnd, 'At Beta Cloud (on the release team), my team and I reduced latency to 46 ms.'),
    rj(acmeBetaAnd, 'My team (Beta Cloud) and I both reduced latency to 46 ms.'),
    rj('API latency increased above 28 ms.', 'Increase API latency.'),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
