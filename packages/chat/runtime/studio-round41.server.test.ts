import { expect, test } from 'bun:test';

import * as StudioChat from '@repo/chat/service/studio-chat';
import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';
import type { StudioHttpReq } from '@repo/chat/testing/studio-chat';

const { allFields } = StudioChatTest;

const distinctThreeLetterWords = (count: number): string =>
  globalThis.Array.from({ length: count }, (_, i) =>
    String.fromCodePoint(
      97 + (Math.floor(i / 676) % 26),
      97 + (Math.floor(i / 26) % 26),
      97 + (i % 26),
    ),
  ).join(', ');

const employerMsg =
  'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions. At Beta Cloud, I cut tail p99 latency from 150 ms to 46 ms across 6 regions. I also built APIs. I improved throughput.';

test('Round-41 chat grounding blocks mixed metrics and possessive free-relative reversals while scaling linearly', async () => {
  const badMetrics = [
    'Across 6 regions — I cut tail p99 latency to 28 ms.',
    'Across 6 regions (at Beta Cloud), I cut tail p99 latency to 28 ms.',
    'Across 6 regions, at Acme Cloud, I cut tail p99 latency to 28 ms.',
    'Across 6 regions, Beta Cloud, I cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms at Acme Cloud (also at Beta Cloud).',
    'Cut tail p99 latency to 28 ms, improved from 150 ms.',
  ];
  const goodMetrics = [
    'Across 4 regions — I cut tail p99 latency to 28 ms.',
    'Across 4 regions (at Acme Cloud), I cut tail p99 latency to 28 ms.',
    'Across 4 regions, at Acme Cloud, I cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms, improved from 120 ms.',
  ];
  for (const bad of badMetrics) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(bad, [employerMsg])).toBe(true);
  }
  for (const good of goodMetrics) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(good, [employerMsg])).toBe(false);
  }

  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    ...badMetrics.map((bad) => [employerMsg, bad, allFields(bad)] as const),
    [
      "I used to prefer public companies, but because the benefits aren't what my family needs, I avoid those companies.",
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what my family needs, I avoid them.",
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
  ];
  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    ...goodMetrics.map((good) => [employerMsg, good, allFields(good)] as const),
    [
      'I used to prefer public companies, and because the benefits are what my family needs, I still prefer those companies.',
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
  ];

  const unitPrompt = StudioChatTest.unitPromptOf();
  for (const longMsg of [
    `I prefer early-stage, ${'teams and '.repeat(1600)}public companies.`,
    `I prefer early-stage, ${'teams and '.repeat(1600)}public companies are something that I do not prefer.`,
  ]) {
    const t0 = performance.now();
    const res = StudioChat.checkedAnswer(
      unitPrompt,
      StudioChatTest.mockReply('I prefer public companies.', { targetStages: ['public'] }).json,
      { mode: 'default', jobs: [], details: [], turns: [], message: longMsg },
    );
    expect(performance.now() - t0).toBeLessThan(100);
    expect(res.updates).toEqual(longMsg.includes('not') ? undefined : { targetStages: ['public'] });
  }

  const metricOnlyEmployerMsg =
    'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions. At Beta Cloud, I cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
  const tDistinct = performance.now();
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      `${distinctThreeLetterWords(4000)}, Cut tail p99 latency to 28 ms at Acme Cloud.`,
      [metricOnlyEmployerMsg],
    ),
  ).toBe(false);
  expect(performance.now() - tDistinct).toBeLessThan(100);

  const distinctHttpMsg = `${distinctThreeLetterWords(720)}, Cut tail p99 latency to 28 ms at Acme Cloud.`;
  const teamsPosHttpMsg = `I prefer early-stage, ${'teams and '.repeat(390)}public companies.`;
  const apiClaim = 'Cut tail p99 latency to 28 ms at Acme Cloud.';
  const extraReqs: ReadonlyArray<StudioHttpReq> = [
    ...(['default', 'interview'] as const).map((mode) => ({
      mode,
      message: `${metricOnlyEmployerMsg} ${distinctHttpMsg}`,
      claim: apiClaim,
      updates: allFields(apiClaim),
    })),
    ...(['default', 'interview'] as const).map((mode) => ({
      mode,
      message: teamsPosHttpMsg,
      claim: 'I prefer public companies.',
      updates: { targetStages: ['public'] as const },
    })),
  ];

  await assertStudioGrounding({
    rejectAll,
    allowAll,
    extraHttp: {
      reqs: extraReqs,
      assertResponses: (responses, totalMs) => {
        expect(totalMs).toBeLessThan(150);
        for (const [idx, res] of responses.entries()) {
          const req = extraReqs[idx];
          expect(res.status).toBe(200);
          expect(res.body).toEqual({
            reply: 'Understood.',
            add: [{ projectId: 'p1', projectName: 'Margin', text: req?.claim ?? '' }],
            correct: [
              {
                factId: 'f1',
                projectName: 'Margin',
                before: StudioChatTest.defaultFactText,
                text: req?.claim ?? '',
              },
            ],
            job: null,
            ...(req?.updates ? { updates: req.updates } : {}),
          });
        }
      },
    },
  });
});
