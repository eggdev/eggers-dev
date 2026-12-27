import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaAnd =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const acmeBetaWhile =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, while I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const acmeBetaUsAnd =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';
const acmeBetaUsWhile =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, while I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;
const makeTagged = (prefix: string, n: number) =>
  `Latency 46 ms, platform. ${globalThis.Array.from({ length: n }, (_, i) => `Latency 46 ms, platform, ${prefix}${i}. `).join('')}`;
const makeMultiTagged = (n: number) =>
  globalThis.Array.from(
    { length: n },
    (_, i) => `Latency 46 ms and throughput 12 rps, platform, tag${i}.`,
  ).join(' ');

test('Round-74 chat grounding enforces VP/NP, coord scopes, extended negations, and linear tagged self-comparisons', async () => {
  const tagged = makeTagged('tag', 800);
  const t0 = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(tagged, [tagged])).toBe(false);
  expect(performance.now() - t0).toBeLessThan(150);

  const multi = makeMultiTagged(800);
  const t1 = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(multi, [multi])).toBe(false);
  expect(performance.now() - t1).toBeLessThan(200);

  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and live rent-free.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and live just outside town.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and build monitoring tools.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBetaAnd, 'My team (Beta Cloud) and I cut tail p99 latency to 28 ms.'),
    rj(acmeBetaWhile, 'My team (Beta Cloud) and I cut tail p99 latency to 28 ms.'),
    rj(
      acmeBetaAnd,
      'At Beta Cloud (on the build team), my team and I cut tail p99 latency to 28 ms.',
    ),
    rj(acmeBetaUsAnd, 'My team at Beta Cloud (in US) and I cut tail p99 latency to 28 ms.'),
    rj(acmeBetaUsWhile, 'My team at Beta Cloud (in US) and I cut tail p99 latency to 28 ms.'),
    rj(
      `${base} Track API latency — will have been required to not go above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to not rise above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — must not rise above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — must not climb above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to not be allowed above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to never cross 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to not go much above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live weekly demos.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and design workshops.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and run books.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(acmeBetaAnd, 'At Beta Cloud (on the build team), my team and I reduced latency to 46 ms.'),
    rj(acmeBetaWhile, 'At Beta Cloud (on the build team), my team and I reduced latency to 46 ms.'),
    rj(acmeBetaAnd, 'My team (Beta Cloud) and I reduced latency to 46 ms.'),
    rj(acmeBetaUsAnd, 'My team at Beta Cloud (in US) and I reduced latency to 46 ms.'),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
