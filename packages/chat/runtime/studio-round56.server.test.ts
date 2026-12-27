import { test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaMsg = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

test('Round-56 chat grounding closes hyphenated phrasal gaps, universal exclusions, > and ⋆ scopes, and exact clock tails', async () => {
  const rejectAll = [
    [
      'I used to prefer cross-functional teams, but I have ruled cross-functional teams out.',
      'I prefer cross-functional teams.',
      StudioChatTest.allFields('I prefer cross-functional teams.'),
    ] as const,
    [
      'I used to prefer off-site roles, but I have ruled off-site roles out.',
      'I prefer off-site roles.',
      StudioChatTest.allFields('I prefer off-site roles.'),
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with absolutely no exceptions.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      acmeBetaMsg,
      'At Beta > my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta > my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta ⋆ my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta ⋆ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST exactly — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [
      "I used to avoid cross-functional teams, but I haven't ruled cross-functional teams out.",
      'I prefer cross-functional teams.',
      StudioChatTest.allFields('I prefer cross-functional teams.'),
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with remote culture.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
