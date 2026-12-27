import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const autoMixedMsg =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const autoSingleMsg =
  'At Beta Cloud, my build automation and release team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';

test('Round-50 chat grounding blocks parenthesized subjects, calendar-date parentheticals, and quadratic build scans', async () => {
  const badParen =
    'At Beta Cloud — my build automation and release team (and I) cut tail p99 latency to 28 ms.';
  const goodParen =
    'At Beta Cloud — my build automation and release team (and I) cut tail p99 latency to 46 ms.';
  expect(StudioMetricGrounding.hasChatMetricMismatch(badParen, [autoMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(goodParen, [autoSingleMsg])).toBe(false);

  const repeatedBuild = `At Beta Cloud — my ${'build '.repeat(5000)}team and I cut tail p99 latency to 28 ms.`;
  const buildStart = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(repeatedBuild, [autoMixedMsg])).toBe(true);
  expect(performance.now() - buildStart).toBeLessThan(80);

  const rejectAll = [
    [autoMixedMsg, badParen, StudioChatTest.allFields(badParen)] as const,
    [
      'I have not, as of May 1, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as of May 1, 2026, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I am not, as of May 1, targeting public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I am not, as of May 1, targeting them.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am not, as of early May, targeting public companies.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I have ruled them out.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      "I used to prefer public companies, but I'm not targeting them for my next role.",
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I stopped targeting them.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not — as of May 1, 2026 — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      autoMixedMsg,
      'At Beta Cloud / my build automation and release team and I cut tail p99 latency to 28 ms.',
      StudioChatTest.allFields(
        'At Beta Cloud / my build automation and release team and I cut tail p99 latency to 28 ms.',
      ),
    ] as const,
    [
      'I used to prefer public companies, but I have ruled public companies out.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I prefer early-stage startups, and I have ruled public companies out.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      "I haven't yet — as of May 1, 2026 — cut latency to 28 ms.",
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta/ my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta/ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta /my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta /my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of 2026-05-01T14:30:00.000Z — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at noon — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta|my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta|my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta/(my team and I) cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta/(my team and I) cut latency to 28 ms.'),
    ] as const,
    [
      'I used to prefer public companies, but I have ruled public companies and large startups out.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I prefer early-stage companies, and I have ruled public companies out.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta • my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta • my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta || my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta || my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 12 noon — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I used to prefer public companies, but I have ruled all companies out for personal reasons.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I have ruled public companies and B2B startups out.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
  ];
  const allowAll = [
    [autoSingleMsg, goodParen, StudioChatTest.allFields(goodParen)] as const,
    [
      "I used to prefer public companies, and I haven't ruled them out.",
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      "I used to prefer public companies, but I haven't ruled all companies out.",
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I prefer early-stage startups, and I have ruled public companies out.',
      'I prefer early-stage startups.',
      { ...StudioChatTest.allFields('I prefer early-stage startups.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I have ruled public companies out.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
