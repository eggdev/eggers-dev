import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const teamMixedMsg =
  'My team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const teamSingleMsg =
  'At Beta Cloud, my team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions. At Acme Cloud, I cut latency to 28 ms across 4 regions.';
const asWellSingleMsg =
  'At Beta Cloud, my team as well as I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions. At Acme Cloud, I cut latency to 28 ms across 4 regions.';
const sreMixedMsg =
  'My site reliability engineering team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const sreSingleMsg =
  'At Beta Cloud, my site reliability engineering team as well as I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const buildMixedMsg =
  'My build team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const buildSingleMsg =
  'At Beta Cloud, my build team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const relMixedMsg =
  'My release and build team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const relSingleMsg =
  'At Beta Cloud, my release and build team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const autoMixedMsg =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const autoSingleMsg =
  'At Beta Cloud, my build automation and release team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const cutCostsMsg = 'At Acme Cloud, my team cut costs. I cut latency to 46 ms at Beta Cloud.';

test('Round-44 coordinated-subject employer scopes reject mixed claims and keep single-employer team controls', async () => {
  const badClaims = [
    'At Beta Cloud — my team and I have also cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team and I cut tail p99 latency to 28 ms.',
    'Across 6 regions — my team and I cut tail p99 latency to 28 ms.',
    'Across 6 regions — my team, SRE, and I have also cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team or I have also cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team as well as I cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team along with I cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team together with I cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team plus I have also cut tail p99 latency to 28 ms.',
    'Across 6 regions — my team as well as I cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team / I cut tail p99 latency to 28 ms.',
  ];
  for (const claim of badClaims) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [teamMixedMsg])).toBe(true);
  }
  const sreBadClaim =
    'At Beta Cloud — my site reliability engineering team as well as I cut tail p99 latency to 28 ms.';
  const buildBadClaim = 'At Beta Cloud — my build team and I cut tail p99 latency to 28 ms.';
  const relBadClaim =
    'At Beta Cloud — my release and build team and I cut tail p99 latency to 28 ms.';
  const autoBadClaim =
    'At Beta Cloud — my build automation and release team and I cut tail p99 latency to 28 ms.';
  const autoCommaBad =
    'At Beta Cloud — my build automation team, release engineering team, and I cut tail p99 latency to 28 ms.';
  expect(StudioMetricGrounding.hasChatMetricMismatch(sreBadClaim, [sreMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(buildBadClaim, [buildMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(relBadClaim, [relMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(autoBadClaim, [autoMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(autoCommaBad, [autoMixedMsg])).toBe(true);

  const goodClaim = 'At Beta Cloud — my team and I have also cut tail p99 latency to 46 ms.';
  const asWellGoodClaim =
    'At Beta Cloud — my team as well as I have also cut tail p99 latency to 46 ms.';
  const sreGoodClaim =
    'At Beta Cloud — my site reliability engineering team as well as I have also cut tail p99 latency to 46 ms.';
  const buildGoodClaim =
    'At Beta Cloud — my build team and I have also cut tail p99 latency to 46 ms.';
  const relGoodClaim =
    'At Beta Cloud — my release and build team and I have also cut tail p99 latency to 46 ms.';
  const autoGoodClaim =
    'At Beta Cloud — my build automation and release team and I cut tail p99 latency to 46 ms.';
  const cutCostsGoodClaim =
    'At Acme Cloud, my team cut costs, and I cut latency to 46 ms at Beta Cloud.';
  expect(StudioMetricGrounding.hasChatMetricMismatch(goodClaim, [teamSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(asWellGoodClaim, [asWellSingleMsg])).toBe(
    false,
  );
  expect(StudioMetricGrounding.hasChatMetricMismatch(sreGoodClaim, [sreSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(buildGoodClaim, [buildSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(relGoodClaim, [relSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(autoGoodClaim, [autoSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(cutCostsGoodClaim, [cutCostsMsg])).toBe(false);

  const rejectAll = [
    ...badClaims.map((c) => [teamMixedMsg, c, StudioChatTest.allFields(c)] as const),
    [sreMixedMsg, sreBadClaim, StudioChatTest.allFields(sreBadClaim)] as const,
    [buildMixedMsg, buildBadClaim, StudioChatTest.allFields(buildBadClaim)] as const,
    [relMixedMsg, relBadClaim, StudioChatTest.allFields(relBadClaim)] as const,
    [autoMixedMsg, autoBadClaim, StudioChatTest.allFields(autoBadClaim)] as const,
    [autoMixedMsg, autoCommaBad, StudioChatTest.allFields(autoCommaBad)] as const,
    [
      'I have not yet cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as yet, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as of yet, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have yet to cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I am not yet targeting public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am not, as yet, targeting public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am not, as of yet, targeting public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'Public companies are yet to be a target for me.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am yet to target public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not, as of today, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I am not, as of today, targeting public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I am not, as of today, targeting them.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer early-stage startups, and I am not, as of today, targeting public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am not, as of Q4, targeting public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not, as of 2026, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [teamSingleMsg, goodClaim, StudioChatTest.allFields(goodClaim)] as const,
    [asWellSingleMsg, asWellGoodClaim, StudioChatTest.allFields(asWellGoodClaim)] as const,
    [sreSingleMsg, sreGoodClaim, StudioChatTest.allFields(sreGoodClaim)] as const,
    [buildSingleMsg, buildGoodClaim, StudioChatTest.allFields(buildGoodClaim)] as const,
    [relSingleMsg, relGoodClaim, StudioChatTest.allFields(relGoodClaim)] as const,
    [autoSingleMsg, autoGoodClaim, StudioChatTest.allFields(autoGoodClaim)] as const,
    [cutCostsMsg, cutCostsGoodClaim, StudioChatTest.allFields(cutCostsGoodClaim)] as const,
    [
      'I used to prefer early-stage startups, and I am not, as of today, targeting public companies.',
      'I prefer early-stage startups.',
      { ...StudioChatTest.allFields('I prefer early-stage startups.'), targetStages: ['early'] },
    ] as const,
    [
      'I avoid early-stage startups, yet I prefer public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
