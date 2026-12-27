import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const acmeBetaMsg = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

test('Round-61 chat grounding enforces label veto, morphology verbs, exclusions, tz parens, rel ops, and compound ops', async () => {
  const rejectAll = [
    [
      'Reduce API latency and increase API throughput. Backend API latency — 28 ms.',
      'Increase API throughput and backend API latency.',
      StudioChatTest.allFields('Increase API throughput and backend API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Private API latency.',
      'Increase API throughput and private API latency.',
      StudioChatTest.allFields('Increase API throughput and private API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track API latency — 28 ms.',
      'Increase API throughput and track API latency.',
      StudioChatTest.allFields('Increase API throughput and track API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Enterprise API latency.',
      'Increase API throughput and enterprise API latency.',
      StudioChatTest.allFields('Increase API throughput and enterprise API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Size API latency.',
      'Increase API throughput and size API latency.',
      StudioChatTest.allFields('Increase API throughput and size API latency.'),
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any time under any circumstances.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions to the rule at any time.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not, as of Jan. 1 at 5:00 p.m. (EST), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as of Jan. 1 at 5:00 p.m. (EST) (exactly), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as of Jan. 1 at 5:00 p.m. (UTC-5), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      StudioChatTest.allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'Latency ≤ 28 ms at Acme.',
      'Latency ≥ 28 ms at Acme.',
      StudioChatTest.allFields('Latency ≥ 28 ms at Acme.'),
    ] as const,
    [
      'Latency <= 28 ms at Acme.',
      'Latency >= 28 ms at Acme.',
      StudioChatTest.allFields('Latency >= 28 ms at Acme.'),
    ] as const,
    [
      'Latency < 28 ms at Acme.',
      'Latency > 28 ms at Acme.',
      StudioChatTest.allFields('Latency > 28 ms at Acme.'),
    ] as const,
    [
      'Latency = 28 ms at Acme.',
      'Latency != 28 ms at Acme.',
      StudioChatTest.allFields('Latency != 28 ms at Acme.'),
    ] as const,
    [
      'Latency ≠ 28 ms at Acme.',
      'Latency 28 ms at Acme.',
      StudioChatTest.allFields('Latency 28 ms at Acme.'),
    ] as const,
    [
      'Margin ≤ -12% at Acme.',
      'Margin ≥ -12% at Acme.',
      StudioChatTest.allFields('Margin ≥ -12% at Acme.'),
    ] as const,
    [
      'Latency at most 28 ms at Acme.',
      'Latency under 28 ms at Acme.',
      StudioChatTest.allFields('Latency under 28 ms at Acme.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta%=my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta%=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta?=my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta?=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta??=my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta??=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta<<=my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta<<=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta**=my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta**=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta<>my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta<>my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta<=>my team and I cut latency to 28 ms.',
      StudioChatTest.allFields('At Beta<=>my team and I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [
      'Reduce API latency and increase API throughput. Track API throughput and visualize API latency.',
      'Increase API throughput and visualize API latency.',
      StudioChatTest.allFields('Increase API throughput and visualize API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track API throughput and quantify API latency.',
      'Increase API throughput and quantify API latency.',
      StudioChatTest.allFields('Increase API throughput and quantify API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track API throughput and summarize API latency.',
      'Increase API throughput and summarize API latency.',
      StudioChatTest.allFields('Increase API throughput and summarize API latency.'),
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone on any type of medical leave.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any time zone.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any case of emergency.',
      'I prefer early-stage companies.',
      { ...StudioChatTest.allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'Latency ≤ 28 ms at Acme.',
      'Latency <= 28 ms at Acme.',
      StudioChatTest.allFields('Latency <= 28 ms at Acme.'),
    ] as const,
    [
      'Latency < 28 ms at Acme.',
      'Latency < 28 ms at Acme.',
      StudioChatTest.allFields('Latency < 28 ms at Acme.'),
    ] as const,
    [
      'Latency == 28 ms at Acme.',
      'Latency = 28 ms at Acme.',
      StudioChatTest.allFields('Latency = 28 ms at Acme.'),
    ] as const,
    [
      'Latency ~ 28 ms at Acme.',
      'Latency ≈ 28 ms at Acme.',
      StudioChatTest.allFields('Latency ≈ 28 ms at Acme.'),
    ] as const,
    [
      'Cut errors by 12% at Acme.',
      'Cut errors by 12% at Acme.',
      StudioChatTest.allFields('Cut errors by 12% at Acme.'),
    ] as const,
    [
      'Why?? Cut latency to 28 ms at Acme.',
      'Why?? Cut latency to 28 ms at Acme.',
      StudioChatTest.allFields('Why?? Cut latency to 28 ms at Acme.'),
    ] as const,
    [
      'Uptime<=99.9% at Acme.',
      'Uptime<=99.9% at Acme.',
      StudioChatTest.allFields('Uptime<=99.9% at Acme.'),
    ] as const,
    [
      'https://example.com?a=1&b=2 at Acme cut latency to 28 ms.',
      'https://example.com?a=1&b=2 at Acme cut latency to 28 ms.',
      StudioChatTest.allFields('https://example.com?a=1&b=2 at Acme cut latency to 28 ms.'),
    ] as const,
  ];

  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency at most 28 ms at Acme.', [
      'Latency <= 28 ms at Acme.',
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency at most 28 ms at Acme.', [
      'Latency ≤ 28 ms at Acme.',
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency under 28 ms at Acme.', [
      'Latency < 28 ms at Acme.',
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency under 28 ms at Acme.', [
      'Latency at most 28 ms at Acme.',
    ]),
  ).toBe(true);

  await assertStudioGrounding({ rejectAll, allowAll });
});
