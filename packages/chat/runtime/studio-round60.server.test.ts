import { test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaMsg = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

test('Round-60 chat grounding closes exclusion intensifiers, neutral verbs, comma clocks, and math/unspaced ops', async () => {
  const rejectAll = [
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any time.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone under any circumstances.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions to the rule at any time.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track API throughput and API latency.',
      'Increase API throughput and API latency.',
      StudioChatTest.allFields('Increase API throughput and API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track API throughput and average API latency.',
      'Increase API throughput and average API latency.',
      StudioChatTest.allFields('Increase API throughput and average API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track API throughput and backend API latency.',
      'Increase API throughput and backend API latency.',
      StudioChatTest.allFields('Increase API throughput and backend API latency.'),
    ] as const,
    [
      'I have not, as of Jan. 1, 2026 at 5:00 p.m. EST on Thursday afternoon give or take 5 minutes, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as of Jan. 1 at 5:00 p.m. EST on Thursday afternoon give or take 5 minutes, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta ≤ my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta ≤ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta ≠ my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta ≠ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta==my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta==my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta!=my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta!=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta<=my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta<=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta>=my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta>=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta+=my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta+=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta&&my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta&&my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta<-my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta<-my team and I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone with disabilities.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone with any disability.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any engineering team.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'Reduce API latency. Increase API throughput and test API latency.',
      'Increase API throughput and test API latency.',
      StudioChatTest.allFields('Increase API throughput and test API latency.'),
    ] as const,
    [
      'Reduce API latency. Increase API throughput and compare API latency.',
      'Increase API throughput and compare API latency.',
      StudioChatTest.allFields('Increase API throughput and compare API latency.'),
    ] as const,
    [
      'Reduce API latency. Increase API throughput. We monitor API latency.',
      'Increase API throughput and monitor API latency.',
      StudioChatTest.allFields('Increase API throughput and monitor API latency.'),
    ] as const,
    [
      'Latency ≤ 28 ms at Acme.',
      'Latency ≤ 28 ms at Acme.',
      StudioChatTest.allFields('Latency ≤ 28 ms at Acme.'),
    ] as const,
    [
      'Uptime<=99.9% at Acme.',
      'Uptime<=99.9% at Acme.',
      StudioChatTest.allFields('Uptime<=99.9% at Acme.'),
    ] as const,
    [
      'Margin was −12% at Acme.',
      'Margin was −12% at Acme.',
      StudioChatTest.allFields('Margin was −12% at Acme.'),
    ] as const,
    [
      'https://example.com?a=1&b=2 at Acme cut latency to 28 ms.',
      'https://example.com?a=1&b=2 at Acme cut latency to 28 ms.',
      StudioChatTest.allFields('https://example.com?a=1&b=2 at Acme cut latency to 28 ms.'),
    ] as const,
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
