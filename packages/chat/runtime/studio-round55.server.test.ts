import { test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaMsg = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

test('Round-55 chat grounding closes mask crossover, Unicode/chevron scopes, EST sharp, and preserves all-companies-with controls', async () => {
  const rejectAll = [
    [
      "I used to prefer public companies, but I haven't ruled startups out and have ruled public companies out.",
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      acmeBetaMsg,
      'At Beta ⁃ my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta ⁃ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta ∙ my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta ∙ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta >> my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta >> my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST sharp — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies without exception.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
  ];
  const allowAll = [
    [
      'I prefer early-stage companies, and I avoid all companies with 500+ employees.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      "I used to prefer public companies, but I haven't ruled all companies out.",
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
