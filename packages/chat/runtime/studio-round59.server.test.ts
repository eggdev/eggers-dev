import { expect, test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';
import * as PrepGroundingVerbs from '@repo/jobs/contract/prep-grounding-verbs';

const acmeBetaMsg = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

test('Round-59 chat grounding closes neutral dir, exclusions, clock combos, ops, and phrasal parity', async () => {
  const tTri = performance.now();
  expect(PrepGroundingVerbs.frontedSepRe.test(`${'▷'.repeat(24)}A`)).toBe(false);
  expect(performance.now() - tTri).toBeLessThan(5);

  const rejectAll = [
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
      'Reduce monitor load and increase API throughput. Monitor load: 40%.',
      'Increase API throughput and monitor load.',
      StudioChatTest.allFields('Increase API throughput and monitor load.'),
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with absolutely no exceptions to the rule.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone whatsoever.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST on Thursday afternoon, give or take 5 minutes — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST on Thursday afternoon give or take 5 minutes — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of January 15, 2026 at 5:00 p.m. Eastern Standard Time on Thursday afternoon, give or take 5 minutes — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta && my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta && my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta == my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta == my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta += my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta += my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta != my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta != my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta // my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta // my team and I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [
      'Reduce API latency and increase API throughput. Track API throughput and monitor API latency.',
      'Increase API throughput and monitor API latency.',
      StudioChatTest.allFields('Increase API throughput and monitor API latency.'),
    ] as const,
    [
      'Reduce API latency and monitor API throughput. Increase API throughput.',
      'Increase API throughput.',
      StudioChatTest.allFields('Increase API throughput.'),
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone with disabilities.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions to the rule on remote work.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer off site roles and have not turned off site roles down.',
      'I prefer off site roles.',
      StudioChatTest.allFields('I prefer off site roles.'),
    ] as const,
    [
      'I prefer off site roles and have not passed off site roles up.',
      'I prefer off site roles.',
      StudioChatTest.allFields('I prefer off site roles.'),
    ] as const,
    [
      'I prefer off site roles and have not cast off site roles aside.',
      'I prefer off site roles.',
      StudioChatTest.allFields('I prefer off site roles.'),
    ] as const,
    [
      'Built C++ and C# services at Acme and cut latency to 28 ms.',
      'Built C++ and C# services at Acme and cut latency to 28 ms.',
      StudioChatTest.allFields('Built C++ and C# services at Acme and cut latency to 28 ms.'),
    ] as const,
    [
      'Worked at Acme & Beta and cut latency to 28 ms.',
      'Worked at Acme & Beta and cut latency to 28 ms.',
      StudioChatTest.allFields('Worked at Acme & Beta and cut latency to 28 ms.'),
    ] as const,
    [
      'https://example.com at Acme cut latency to 28 ms.',
      'https://example.com at Acme cut latency to 28 ms.',
      StudioChatTest.allFields('https://example.com at Acme cut latency to 28 ms.'),
    ] as const,
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});
