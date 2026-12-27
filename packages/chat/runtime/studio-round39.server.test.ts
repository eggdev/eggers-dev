import { expect, test } from 'bun:test';

import * as StudioChat from '@repo/chat/service/studio-chat';
import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const { allFields } = StudioChatTest;

const employerMsg =
  'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions. At Beta Cloud, I cut tail p99 latency from 150 ms to 46 ms across 6 regions.';

test('Round-39 chat grounding blocks cross-employer mixing and structural free-relative reversals while scaling linearly', async () => {
  for (const bad of [
    'At Beta Cloud across 6 regions, I cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms at Acme Cloud (and at Beta Cloud).',
    'Cut tail p99 latency to 28 ms, a cut from 150 ms.',
  ]) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(bad, [employerMsg])).toBe(true);
  }
  for (const good of [
    'At Acme Cloud across 4 regions, I cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms, a cut from 120 ms.',
    'Cut tail p99 latency to 28 ms at Acme Cloud (compared with 46 ms at Beta Cloud).',
  ]) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(good, [employerMsg])).toBe(false);
  }

  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      employerMsg,
      'At Beta Cloud across 6 regions, I cut tail p99 latency to 28 ms.',
      allFields('At Beta Cloud across 6 regions, I cut tail p99 latency to 28 ms.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud (and at Beta Cloud).',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud (and at Beta Cloud).'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, a cut from 150 ms.',
      allFields('Cut tail p99 latency to 28 ms, a cut from 150 ms.'),
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what I consider important, I avoid them.",
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what I can live with, I avoid them.",
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
    [
      "I used to prefer public companies, but because the benefits aren't something I can live with, I avoid them.",
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
  ];

  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      employerMsg,
      'At Acme Cloud across 4 regions, I cut tail p99 latency to 28 ms.',
      allFields('At Acme Cloud across 4 regions, I cut tail p99 latency to 28 ms.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, a cut from 120 ms.',
      allFields('Cut tail p99 latency to 28 ms, a cut from 120 ms.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud (compared with 46 ms at Beta Cloud).',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud (compared with 46 ms at Beta Cloud).'),
    ],
    [
      'I used to prefer public companies, and because the benefits are what I consider important, I still prefer them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
  ];

  const perfApiMsg = `Cut tail p99 latency to 28 ms, ${'api,'.repeat(980)}at Acme Cloud.`;
  const perfApiClaim = 'Cut tail p99 latency to 28 ms at Acme Cloud.';
  const perfTeamsLongMsg = `I avoid early-stage, ${'teams and '.repeat(1600)}public companies.`;
  const perfTeamsHttpMsg = `I avoid early-stage, ${'teams and '.repeat(390)}public companies.`;

  const longChatStart = performance.now();
  const checkedLong = StudioChat.checkedAnswer(
    StudioChatTest.unitPromptOf(),
    StudioChatTest.mockReply('I prefer public companies.', { targetStages: ['public'] }).json,
    { mode: 'default', jobs: [], details: [], turns: [], message: perfTeamsLongMsg },
  );
  expect(performance.now() - longChatStart).toBeLessThan(100);
  expect(checkedLong.add).toEqual([]);
  expect(checkedLong.updates).toBeUndefined();

  await assertStudioGrounding({
    rejectAll,
    allowAll,
    extraHttp: {
      reqs: [
        {
          mode: 'default',
          message: perfApiMsg,
          claim: perfApiClaim,
          updates: allFields(perfApiClaim),
        },
        {
          mode: 'interview',
          message: perfApiMsg,
          claim: perfApiClaim,
          updates: allFields(perfApiClaim),
        },
        {
          mode: 'default',
          message: perfTeamsHttpMsg,
          claim: 'I prefer public companies.',
          updates: { targetStages: ['public'] },
        },
      ],
      assertResponses: (responses, totalMs) => {
        expect(totalMs).toBeLessThan(150);
        expect(responses.at(-1)?.body).toEqual({
          reply: 'Understood.',
          add: [],
          correct: [],
          job: null,
        });
      },
    },
  });
});
