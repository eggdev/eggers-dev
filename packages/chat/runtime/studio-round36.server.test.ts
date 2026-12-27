import { expect, test } from 'bun:test';

import * as StudioChat from '@repo/chat/service/studio-chat';
import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

const { allFields } = StudioChatTest;

const employerMsg =
  'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions. At Beta Cloud, I cut tail p99 latency from 150 ms to 46 ms across 6 regions.';

test('Round-36 chat grounding blocks cross-employer mixing and free-relative reversals while keeping controls valid', async () => {
  for (const bad of [
    'Cut tail p99 latency to 28 ms (Beta Cloud across 6 regions).',
    'Cut tail p99 latency to 28 ms across 6 regions.',
    'Cut tail p99 latency from 150 ms to 28 ms.',
    'Cut tail p99 latency from 150 ms, to 28 ms.',
    'Cut tail p99 latency from 150 ms (Beta Cloud) to 28 ms.',
    'Cut tail p99 latency to 28 ms at Acme Cloud and Beta Cloud.',
    'Cut tail p99 latency to 28 ms at Acme Cloud and at Beta Cloud across 6 regions.',
    'Cut tail p99 latency to 28 ms at Acme Cloud and Beta Cloud across 6 regions.',
    'Cut tail p99 latency from 150 ms, and to 28 ms.',
  ]) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(bad, [employerMsg])).toBe(true);
  }
  for (const good of [
    'Cut tail p99 latency to 28 ms across 4 regions.',
    'Cut tail p99 latency to 46 ms across 6 regions.',
    'Cut tail p99 latency to 28 ms at Acme Cloud, with Beta Cloud at 46 ms.',
    'Cut tail p99 latency to 28 ms at Acme Cloud, compared with 46 ms at Beta Cloud.',
    'Cut tail p99 latency to 28 ms at Acme Cloud compared with 46 ms at Beta Cloud.',
    'Cut tail p99 latency to 28 ms at Acme Cloud, in contrast to 46 ms at Beta Cloud.',
    'Cut tail p99 latency from 150 ms to 46 ms at Beta Cloud and to 28 ms at Acme Cloud.',
  ]) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(good, [employerMsg])).toBe(false);
  }

  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms (Beta Cloud across 6 regions).',
      allFields('Cut tail p99 latency to 28 ms (Beta Cloud across 6 regions).'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms across 6 regions.',
      allFields('Cut tail p99 latency to 28 ms across 6 regions.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency from 150 ms to 28 ms.',
      allFields('Cut tail p99 latency from 150 ms to 28 ms.'),
    ],
    [
      'I used to prefer public companies, but because the benefits are not compatible with what I need, I avoid them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but because the benefits are not what I need, I avoid them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but because the roles do not match what I am looking for, I avoid them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but because the hours do not fit how I work, I avoid them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      employerMsg,
      'Cut tail p99 latency from 150 ms, to 28 ms.',
      allFields('Cut tail p99 latency from 150 ms, to 28 ms.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency from 150 ms (Beta Cloud) to 28 ms.',
      allFields('Cut tail p99 latency from 150 ms (Beta Cloud) to 28 ms.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud and Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud and Beta Cloud.'),
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what I really need, I avoid them.",
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what I currently need, I avoid them.",
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      "I used to prefer public companies, but because the hours don't fit how I normally work, I avoid them.",
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what really works for me, I avoid them.",
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud and at Beta Cloud across 6 regions.',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud and at Beta Cloud across 6 regions.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud and Beta Cloud across 6 regions.',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud and Beta Cloud across 6 regions.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency from 150 ms, and to 28 ms.',
      allFields('Cut tail p99 latency from 150 ms, and to 28 ms.'),
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what I sometimes need, I avoid them.",
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what I once wanted, I avoid them.",
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what I used to want, I avoid them.",
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but because the benefits are what I no longer want, I avoid them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
  ];

  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms across 4 regions.',
      allFields('Cut tail p99 latency to 28 ms across 4 regions.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud, with Beta Cloud at 46 ms.',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud, with Beta Cloud at 46 ms.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud, compared with 46 ms at Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud, compared with 46 ms at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud compared with 46 ms at Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud compared with 46 ms at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency from 150 ms to 46 ms at Beta Cloud and to 28 ms at Acme Cloud.',
      allFields(
        'Cut tail p99 latency from 150 ms to 46 ms at Beta Cloud and to 28 ms at Acme Cloud.',
      ),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud, in contrast to 46 ms at Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud, in contrast to 46 ms at Beta Cloud.'),
    ],
    [
      'I used to prefer public companies, and because the benefits are compatible with what I need, I still prefer them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
  ];

  await assertStudioGrounding({ rejectAll, allowAll });
});

test('Round-37 pathological chat whitespace checks preserve grounding outcomes in linear time', () => {
  const prompt = StudioChatTest.unitPromptOf();
  for (const [message, claim, updates, accept] of [
    [
      `I prefer ${' '.repeat(3900)}remote work.`,
      'I prefer remote work.',
      { howIWork: 'I prefer remote work.' },
      true,
    ],
    [
      `I avoid early-stage, ${' '.repeat(3900)}public companies.`,
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
      false,
    ],
    [
      `I avoid early-stage, word and${' '.repeat(3900)}x\u2028y public companies.`,
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
      false,
    ],
    [
      `Cut tail p99 latency ${'from 150 ms, '.repeat(1500)}to 28 ms.`,
      'Cut tail p99 latency to 28 ms.',
      { howIWork: 'Cut tail p99 latency to 28 ms.' },
      true,
    ],
  ] as const) {
    const t0 = performance.now();
    const out = StudioChat.checkedAnswer(prompt, StudioChatTest.mockReply(claim, updates).json, {
      mode: 'default',
      jobs: [],
      details: [],
      turns: [],
      message,
    });
    expect(performance.now() - t0).toBeLessThan(500);
    if (accept) {
      expect(out.add).toHaveLength(1);
      expect(out.updates).toEqual(updates);
    } else {
      expect(out.add).toEqual([]);
      expect(out.updates).toBeUndefined();
    }
  }
});
