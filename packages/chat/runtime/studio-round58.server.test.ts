import { test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaMsg = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

test('Round-58 chat grounding closes neutral dir, exclusions, clock tails, phrasal gaps, and ++/... delimiters', async () => {
  const rejectAll = [
    [
      'Reduce API latency and increase API throughput. Track average API latency.',
      'Increase API throughput and average API latency.',
      StudioChatTest.allFields('Increase API throughput and average API latency.'),
    ] as const,
    [
      'Reduce build times and increase API throughput. Track average build times.',
      'Increase API throughput and average build times.',
      StudioChatTest.allFields('Increase API throughput and average build times.'),
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies without exception for any reason.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions for any reason.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with absolutely no exceptions to this rule.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST on Thursday afternoon — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST earlier today — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST give or take a minute — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST give or take 5 minutes — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I used to prefer off site roles, but I have ruled off site roles out.',
      'I prefer off site roles.',
      StudioChatTest.allFields('I prefer off site roles.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta ++ my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta ++ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta ... my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta ... my team and I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [
      'Reduce API latency and monitor API throughput. Increase API throughput.',
      'Increase API throughput.',
      StudioChatTest.allFields('Increase API throughput.'),
    ] as const,
    [
      'Reduce API latency and monitor API throughput. Increase API throughput.',
      'Reduce API latency and monitor API throughput.',
      StudioChatTest.allFields('Reduce API latency and monitor API throughput.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track average API latency.',
      'Increase API throughput and track average API latency.',
      StudioChatTest.allFields('Increase API throughput and track average API latency.'),
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions allowed for caregivers.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      "I prefer off site roles and haven't ruled off site roles out.",
      'I prefer off site roles.',
      StudioChatTest.allFields('I prefer off site roles.'),
    ] as const,
    [
      'Built C++ services at Acme and cut latency to 28 ms.',
      'Built C++ services at Acme and cut latency to 28 ms.',
      StudioChatTest.allFields('Built C++ services at Acme and cut latency to 28 ms.'),
    ] as const,
    [
      'Cut latency to 28 ms at Acme... Cut latency to 46 ms at Beta.',
      'Cut latency to 46 ms at Beta.',
      StudioChatTest.allFields('Cut latency to 46 ms at Beta.'),
    ] as const,
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
