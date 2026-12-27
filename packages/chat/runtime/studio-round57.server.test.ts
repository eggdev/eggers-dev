import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaMsg = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

test('Round-57 chat grounding closes direction reversals, exclusions, nb-hyphens, symbols, clock tails, and whitespace backtracking', async () => {
  const wsPayload = `At Beta >${' '.repeat(16_384)}my team and I cut latency to 28 ms.`;
  const tWs = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(wsPayload, [acmeBetaMsg])).toBe(true);
  expect(performance.now() - tWs).toBeLessThan(20);

  const rejectAll = [
    [
      'Reduce build times and increase API throughput.',
      'Increase API throughput and build times.',
      StudioChatTest.allFields('Increase API throughput and build times.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput.',
      'Increase API throughput and latency.',
      StudioChatTest.allFields('Increase API throughput and latency.'),
    ] as const,
    [
      'Reduce monitoring delays and increase API throughput.',
      'Increase API throughput and monitoring delays.',
      StudioChatTest.allFields('Increase API throughput and monitoring delays.'),
    ] as const,
    [
      'Reduce write latency and increase API throughput.',
      'Increase API throughput and write latency.',
      StudioChatTest.allFields('Increase API throughput and write latency.'),
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with not a single exception.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with 0 exceptions.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies under no circumstances.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no ifs or buts.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer cross\u2011functional teams, but I have ruled cross\u2011functional teams out.',
      'I prefer cross\u2011functional teams.',
      StudioChatTest.allFields('I prefer cross\u2011functional teams.'),
    ] as const,
    [
      'I used to prefer off\u2011site roles, but I have ruled off\u2011site roles out.',
      'I prefer off\u2011site roles.',
      StudioChatTest.allFields('I prefer off\u2011site roles.'),
    ] as const,
    [
      'I used to prefer cross functional teams, but I have ruled cross functional teams out.',
      'I prefer cross functional teams.',
      StudioChatTest.allFields('I prefer cross functional teams.'),
    ] as const,
    [
      'I used to prefer writing tools, but I have ruled writing tools out.',
      'I prefer writing tools.',
      StudioChatTest.allFields('I prefer writing tools.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta * my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta * my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta < my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta < my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta ~ my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta ~ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta + my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta + my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta … my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta … my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST or thereabouts — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST (exactly) — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. E.S.T. exactly — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [
      'Reduce API latency. Increase API throughput. monitor API throughput.',
      'Reduce API latency and monitor API throughput.',
      StudioChatTest.allFields('Reduce API latency and monitor API throughput.'),
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no carve-outs for remote workers.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no real exemptions for remote staff.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'Cut latency at a growth-stage startup.',
      'Cut latency at a growth-stage startup.',
      {
        ...StudioChatTest.allFields('Cut latency at a growth-stage startup.'),
        targetStages: ['growth'],
      },
    ] as const,
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
