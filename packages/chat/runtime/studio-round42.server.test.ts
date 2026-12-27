import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import * as StudioPolarity from '@repo/chat/service/studio-polarity';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const { allFields } = StudioChatTest;

const mixedEmployerMsg =
  'I cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const auxHaveMixedMsg =
  'I have also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const dropBringMixedMsg =
  'At Acme Cloud, I cut tail p99 latency to 28 ms. At Beta Cloud, I had a latency drop bringing latency down from 150 ms to 46 ms across 6 regions.';
const singleEmployerMsg =
  'At Acme Cloud, I also cut tail p99 latency from 150 ms to 28 ms across 6 regions. At Beta Cloud, I reduced latency to 46 ms across 4 regions.';
const dropBringSingleMsg =
  'At Acme Cloud, I cut tail p99 latency from 150 ms to 28 ms across 6 regions, a latency drop bringing latency down. At Beta Cloud, I reduced latency to 46 ms across 4 regions.';

test('Round-42 chat grounding blocks mixed metrics, enforces coordinated reversals, and scales linearly on repeated clefts', async () => {
  const badMixed = [
    'Across 6 regions — I also cut tail p99 latency to 28 ms.',
    'Across 6 regions — also I cut tail p99 latency to 28 ms.',
    'Across 6 regions — and I cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms, a cut in latency from 150 ms.',
    'Cut tail p99 latency to 28 ms, a latency cut from 150 ms.',
    'Cut tail p99 latency to 28 ms, a latency drop from 150 ms.',
  ];
  for (const claim of badMixed) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [mixedEmployerMsg])).toBe(true);
  }
  for (const claim of [
    'Cut tail p99 latency to 28 ms, a latency drop from 150 ms.',
    'Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.',
  ]) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [singleEmployerMsg])).toBe(false);
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [dropBringSingleMsg])).toBe(false);
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [dropBringMixedMsg])).toBe(true);
  }
  const goodSingle = [
    'Across 6 regions — I also cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms, a cut in latency from 150 ms.',
    'Cut tail p99 latency to 28 ms, a latency cut from 150 ms.',
  ];
  for (const claim of goodSingle) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [singleEmployerMsg])).toBe(false);
  }

  const badReversals = [
    "I used to prefer public companies, but because the benefits aren't what my family and I need, I avoid those companies.",
    "I used to prefer public companies, but because the benefits aren't what I and my family need, I avoid those companies.",
    "I used to prefer public companies, but because the benefits don't work for my family and I, I avoid those companies.",
    "I used to prefer public companies, but because the benefits aren't what my wife, kids, and I need, I avoid those companies.",
  ];
  for (const turn of badReversals) {
    expect(StudioPolarity.hasActivePositiveMatch([turn], /\bpublic\b/iu)).toBe(false);
    expect(StudioPolarity.polarityStemsOf([turn]).positive.has('public')).toBe(false);
  }

  const goodReversalCtrl =
    'I used to prefer public companies, and because the benefits are what my family and I need, I prefer them.';
  expect(StudioPolarity.hasActivePositiveMatch([goodReversalCtrl], /\bpublic\b/iu)).toBe(true);
  expect(
    StudioPolarity.hasActivePositiveMatch(
      ['I avoid public companies because benefits work for me and I prefer startups.'],
      /\bstartups?\b/iu,
    ),
  ).toBe(true);

  const cleft800 = `${'teams are things that '.repeat(800)}I do not prefer. I prefer public companies.`;
  const tUnit = performance.now();
  const cleftPol = StudioPolarity.polarityStemsOf([cleft800]);
  const cleftTeams = StudioPolarity.hasActivePositiveMatch([cleft800], /\bteams?\b/iu);
  const cleftPublic = StudioPolarity.hasActivePositiveMatch([cleft800], /\bpublic\b/iu);
  expect(performance.now() - tUnit).toBeLessThan(100);
  expect(cleftPol.positive.has('public')).toBe(true);
  expect(cleftPol.negated.has('team')).toBe(true);
  expect(cleftTeams).toBe(false);
  expect(cleftPublic).toBe(true);

  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    ...badMixed.map((c) => [mixedEmployerMsg, c, allFields(c)] as const),
    [
      auxHaveMixedMsg,
      'Across 6 regions — I have also cut tail p99 latency to 28 ms.',
      allFields('Across 6 regions — I have also cut tail p99 latency to 28 ms.'),
    ],
    [
      auxHaveMixedMsg,
      "Across 6 regions — I've also cut tail p99 latency to 28 ms.",
      allFields("Across 6 regions — I've also cut tail p99 latency to 28 ms."),
    ],
    [
      dropBringMixedMsg,
      'Cut tail p99 latency to 28 ms, a latency drop from 150 ms.',
      allFields('Cut tail p99 latency to 28 ms, a latency drop from 150 ms.'),
    ],
    [
      dropBringMixedMsg,
      'Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.',
      allFields('Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.'),
    ],
    ...badReversals.map(
      (turn) =>
        [
          turn,
          'I prefer public companies.',
          {
            howIWork: 'I prefer public companies.',
            careerDirection: 'I prefer public companies.',
            targetStages: ['public'],
          },
        ] as const,
    ),
  ];

  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    ...goodSingle.map((c) => [singleEmployerMsg, c, allFields(c)] as const),
    [
      dropBringSingleMsg,
      'Cut tail p99 latency to 28 ms, a latency drop from 150 ms.',
      allFields('Cut tail p99 latency to 28 ms, a latency drop from 150 ms.'),
    ],
    [
      dropBringSingleMsg,
      'Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.',
      allFields('Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.'),
    ],
    [
      goodReversalCtrl,
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
  ];

  await assertStudioGrounding({
    rejectAll,
    allowAll,
    extraHttp: {
      reqs: [
        {
          mode: 'default',
          message: 'I avoid public companies.',
          turns: globalThis.Array.from({ length: 12 }, () => ({
            said: `${'teams are things that '.repeat(176)}I do not prefer.`,
            answer: 'Noted.',
          })),
          claim: 'I prefer teams.',
          updates: { howIWork: 'I prefer teams.', targetStages: ['public'] },
        },
      ],
      assertResponses: (responses, totalMs) => {
        expect(totalMs).toBeLessThan(200);
        const lastHttp = responses.at(-1);
        expect(lastHttp?.status).toBe(200);
        expect(lastHttp?.body).toEqual({ reply: 'Understood.', add: [], correct: [], job: null });
      },
    },
  });
});
