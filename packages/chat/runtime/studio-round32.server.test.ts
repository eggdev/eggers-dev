import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const employerMsg =
  'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions. At Beta Cloud, I cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const fiscalMsg =
  'Last fiscal year, US margin was -12% and UK margin was 12%. Last calendar year, US margin was 12% and UK margin was -12%.';
const quarterMsg =
  'Last quarter, US margin was -12% and UK margin was 12%. This quarter, US margin was 12% and UK margin was -12%.';

test('Round-32 chat grounding blocks fiscal/calendar, employer, spaced-paren quarter, and for-me reversals while allowing period paraphrases', async () => {
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Last fiscal year, US margin was 12%.', [
      fiscalMsg,
    ]),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Last calendar year, US margin was -12%.', [
      fiscalMsg,
    ]),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Previous fiscal year, US margin was -12%.', [
      fiscalMsg,
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Cut tail p99 latency to 28 ms (6 regions) at Beta Cloud.',
      [employerMsg],
    ),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Cut tail p99 latency to 28 ms: 6 regions at Beta Cloud.',
      [employerMsg],
    ),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Cut tail p99 latency to 28 ms / 6 regions at Beta Cloud.',
      [employerMsg],
    ),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was 12% (US) — last quarter.', [
      quarterMsg,
    ]),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was -12% (US) — previous quarter.', [
      quarterMsg,
    ]),
  ).toBe(false);

  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      fiscalMsg,
      'Last fiscal year, US margin was 12%.',
      StudioChatTest.allFields('Last fiscal year, US margin was 12%.'),
    ],
    [
      fiscalMsg,
      'Last calendar year, US margin was -12%.',
      StudioChatTest.allFields('Last calendar year, US margin was -12%.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms (6 regions) at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms (6 regions) at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms: 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms: 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms / 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms / 6 regions at Beta Cloud.'),
    ],
    [
      quarterMsg,
      'The margin was 12% (US) — last quarter.',
      StudioChatTest.allFields('The margin was 12% (US) — last quarter.'),
    ],
    [
      'I used to prefer public companies, but because the benefits are not great for me, I avoid them.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but because the teams do not suit me, I avoid them.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms — 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms — 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms, 6 regions at Beta Cloud.'),
    ],
    [
      quarterMsg,
      'The margin was 12% (US) | last quarter.',
      StudioChatTest.allFields('The margin was 12% (US) | last quarter.'),
    ],
    [
      'I used to prefer public companies, but because the benefits do not suit my family, I avoid them.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but because the benefits do not meet my expectations, I avoid them.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, with 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms, with 6 regions at Beta Cloud.'),
    ],
    [
      'I used to prefer public companies, but because the benefits are not great for our team, I avoid them.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, at Beta Cloud across 6 regions.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms, at Beta Cloud across 6 regions.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, at Beta Cloud, 6 regions.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms, at Beta Cloud, 6 regions.'),
    ],
    [
      'I used to prefer public companies, but because the benefits are not compatible with my needs, I avoid them.',
      'I prefer public companies.',
      { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
  ];

  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      fiscalMsg,
      'Previous fiscal year, US margin was -12%.',
      StudioChatTest.allFields('Previous fiscal year, US margin was -12%.'),
    ],
    [
      quarterMsg,
      'The margin was 12% (US) — current quarter.',
      StudioChatTest.allFields('The margin was 12% (US) — current quarter.'),
    ],
    [
      quarterMsg,
      'The margin was -12%, in the US, previous quarter.',
      StudioChatTest.allFields('The margin was -12%, in the US, previous quarter.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms (6 regions) at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 46 ms (6 regions) at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms: 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 46 ms: 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms / 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 46 ms / 6 regions at Beta Cloud.'),
    ],
    [
      'I prefer public companies. Because external recruiters keep spamming me, I avoid them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      quarterMsg,
      'The margin was -12% (US) during the last quarter.',
      StudioChatTest.allFields('The margin was -12% (US) during the last quarter.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms — 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 46 ms — 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms, with 6 regions at Beta Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 46 ms, with 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud, with Beta Cloud at 46 ms.',
      StudioChatTest.allFields(
        'Cut tail p99 latency to 28 ms at Acme Cloud, with Beta Cloud at 46 ms.',
      ),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms, at Beta Cloud across 6 regions.',
      StudioChatTest.allFields('Cut tail p99 latency to 46 ms, at Beta Cloud across 6 regions.'),
    ],
  ];

  await assertStudioGrounding({ rejectAll, allowAll, factText: 'Tracked margin shifts.' });
});
