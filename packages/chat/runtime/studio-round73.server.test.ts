import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaAnd =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...StudioChatTest.allFields(c), ...extra }] as const;
const makeTagged = (prefix: string, n: number) =>
  `Latency 46 ms, platform. ${globalThis.Array.from({ length: n }, (_, i) => `Latency 46 ms, platform, ${prefix}${i}. `).join('')}`;

test('Round-73 chat grounding enforces VP/NP, coord scopes, while controls, post-infinitive negations, and O(N) unbacked tags', async () => {
  const t0 = performance.now();
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(makeTagged('new', 800), [makeTagged('tag', 800)]),
  ).toBe(false);
  expect(performance.now() - t0).toBeLessThan(150);

  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and live close to home.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and build pipelines.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBetaAnd, 'My team (at Beta Cloud) and I cut tail p99 latency to 28 ms.'),
    rj(acmeBetaAnd, 'My team at Beta Cloud and I cut tail p99 latency to 28 ms.'),
    rj(
      acmeBetaAnd,
      'At Beta Cloud (on the build team), my team and I cut tail p99 latency to 28 ms.',
    ),
    rj(
      'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.',
      'At Beta Cloud (in US) I cut tail p99 latency to 28 ms.',
    ),
    rj(
      'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.',
      'Beta Cloud (in US) I cut tail p99 latency to 28 ms.',
    ),
    rj(
      `${base} Track API latency — is required to not go above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — ought to never go above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to not be above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and design sprints.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(acmeBetaAnd, 'My team (at Beta Cloud) and I reduced latency to 46 ms.'),
    rj(
      acmeBetaAnd,
      'Across 6 regions (at Beta Cloud, while on the build team), my team and I reduced latency to 46 ms.',
    ),
    rj(
      acmeBetaAnd,
      'I cut tail p99 latency to 28 ms (at Acme Cloud, while on the build team) and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.',
    ),
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
