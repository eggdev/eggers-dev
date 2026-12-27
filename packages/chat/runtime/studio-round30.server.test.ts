import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const employerMsg =
  'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions. At Beta Cloud, I cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const quarterMsg =
  'Last quarter, US margin was -12% and UK margin was 12%. This quarter, US margin was 12% and UK margin was -12%.';

test('Round-30 chat grounding enforces clause-final employer attribution, relative periods, and causal plural-attribute reversals across modes', async () => {
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Cut tail p99 latency to 28 ms across 6 regions at Beta Cloud.',
      [employerMsg],
    ),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Cut tail p99 latency to 28 ms across 6 regions (at Beta Cloud).',
      [employerMsg],
    ),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Cut tail p99 latency to 46 ms across 6 regions at Beta Cloud.',
      [employerMsg],
    ),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was 12%, in the US, last quarter.', [
      quarterMsg,
    ]),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was -12%, in the UK, last quarter.', [
      quarterMsg,
    ]),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was -12%, in the US, last quarter.', [
      quarterMsg,
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was 12%, in the US, this quarter.', [
      quarterMsg,
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was 12%, in the US, current quarter.', [
      quarterMsg,
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was 12% (US) last quarter.', [
      quarterMsg,
    ]),
  ).toBe(true);

  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms across 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms across 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms across 6 regions (at Beta Cloud).',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms across 6 regions (at Beta Cloud).'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms across 6 regions, at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms across 6 regions, at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, across 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms, across 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms (across 6 regions) at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms (across 6 regions) at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms (across 6 regions at Beta Cloud).',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms (across 6 regions at Beta Cloud).'),
    ],
    [
      quarterMsg,
      'The margin was 12%, in the US, last quarter.',
      StudioChatTest.allFields('The margin was 12%, in the US, last quarter.'),
    ],
    [
      quarterMsg,
      'The margin was 12% (US) last quarter.',
      StudioChatTest.allFields('The margin was 12% (US) last quarter.'),
    ],
    [
      quarterMsg,
      'The margin was 12% (US), last quarter.',
      StudioChatTest.allFields('The margin was 12% (US), last quarter.'),
    ],
    [
      'I prefer public companies. Because external recruiters keep spamming me, I avoid them.',
      'I prefer external recruiters.',
      StudioChatTest.allFields('I prefer external recruiters.'),
    ],
    [
      quarterMsg,
      'The margin was -12%, in the UK, last quarter.',
      StudioChatTest.allFields('The margin was -12%, in the UK, last quarter.'),
    ],
    [
      quarterMsg,
      'The margin was 12%, in the US, prior quarter.',
      StudioChatTest.allFields('The margin was 12%, in the US, prior quarter.'),
    ],
    ...(
      [
        'I used to prefer public companies, but because the benefits are not great, I avoid them.',
        'I used to prefer public companies, but because the teams do not move fast enough, I avoid them.',
        'I used to prefer public companies, but because the perks are weak, I avoid them.',
        'I used to prefer public companies, but because the teams move slowly, I avoid them.',
        'I used to prefer public companies, but because the benefits are not great, I am no longer interested.',
        'I used to prefer public companies, but because the roles are too narrow, I avoid them.',
      ] as const
    ).map(
      (msg) =>
        [
          msg,
          'I prefer public companies.',
          { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
        ] as const,
    ),
  ];

  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms across 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 46 ms across 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms across 4 regions (at Acme Cloud).',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms across 4 regions (at Acme Cloud).'),
    ],
    [
      quarterMsg,
      'The margin was -12%, in the US, last quarter.',
      StudioChatTest.allFields('The margin was -12%, in the US, last quarter.'),
    ],
    [
      quarterMsg,
      'The margin was 12%, in the US, this quarter.',
      StudioChatTest.allFields('The margin was 12%, in the US, this quarter.'),
    ],
    [
      quarterMsg,
      'The margin was -12% (US) last quarter.',
      StudioChatTest.allFields('The margin was -12% (US) last quarter.'),
    ],
    [
      'Current quarter, US margin was 12%.',
      'The margin was 12%, in the US, current quarter.',
      StudioChatTest.allFields('The margin was 12%, in the US, current quarter.'),
    ],
    [
      'I prefer public companies. Because external recruiters keep spamming me, I avoid them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Because enterprise clients move too slowly, I avoid them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I used to prefer early startups, but now I prefer public companies. Even when tech startups recruit them, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Since my new job requires commuting, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. While Go is popular, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Since Go is not fast, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
  ];

  await assertStudioGrounding({ rejectAll, allowAll, factText: 'Tracked margin shifts.' });
});
