import { expect, test } from 'bun:test';

import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';

test('HTTP /studio/chat rejects swapped/sign-flipped metrics, +12% from 12%, and while-frame reversals while keeping possessive-frame controls', async () => {
  const rejectCases: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> =
    [
      [
        'Gross margin was -12% and net margin was 12%.',
        'Gross margin was 12% and net margin was -12%.',
        { howIWork: 'Gross margin was 12% and net margin was -12%.' },
      ],
      ['Gross margin was 12%.', 'Gross margin was +12%.', { howIWork: 'Gross margin was +12%.' }],
      ['Gross margin was 12%.', 'Gross margin was + 12%.', { howIWork: 'Gross margin was + 12%.' }],
      ['Gross margin was - 12%.', 'Gross margin was 12%.', { howIWork: 'Gross margin was 12%.' }],
      ['Gross margin was 12%.', 'Gross margin was - 12%.', { howIWork: 'Gross margin was - 12%.' }],
      [
        'I used to prefer public companies, but while working remotely, I avoid them.',
        'I prefer public companies.',
        { howIWork: 'I prefer public companies.', targetStages: ['public'] },
      ],
      [
        'I used to prefer public companies, but while I work remotely, I avoid them.',
        'I prefer public companies.',
        { howIWork: 'I prefer public companies.', targetStages: ['public'] },
      ],
      [
        'I used to prefer public companies, but although I went remote, I avoid them.',
        'I prefer public companies.',
        { howIWork: 'I prefer public companies.', targetStages: ['public'] },
      ],
    ];
  const allowCases: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin was -12% and net margin was 12%.',
      { howIWork: 'Gross margin was -12% and net margin was 12%.' },
    ],
    ['Gross margin was - 12%.', 'Gross margin was -12%.', { howIWork: 'Gross margin was -12%.' }],
    [
      'I prefer public companies. Since my hybrid work requires commuting, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
  ];

  await assertStudioGrounding({
    rejectAll: rejectCases,
    allowAll: allowCases,
    factText: 'Tracked margin shifts.',
  });
});

test('HTTP /studio/chat rejects Round-24 conjunction reversals, attached unit swaps, and sentence-split metric swaps across all modes and fields', async () => {
  expect(StudioMetricGrounding.chatNumbersIn('- 3+ years running queues')).toEqual(['3']);
  expect(StudioMetricGrounding.chatNumbersIn('+ 5 years building APIs')).toEqual(['5']);
  expect(StudioMetricGrounding.chatNumbersIn('-12bps spread')).toEqual(['-12']);
  expect(StudioMetricGrounding.chatNumbersIn('10bps - 12bps')).toEqual(['10', '12']);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Gross margin? It was -12 bps. Net margin? It was 12 bps.',
      ['Gross margin was -12bps and net margin was 12bps.'],
    ),
  ).toBe(false);

  const conjList = [
    'while',
    'whilst',
    'whenever',
    'wherever',
    'although',
    'though',
    'unless',
    'even though',
    'even if',
    'whereas',
  ];
  const rejectAll = [
    ...conjList.map(
      (conj) =>
        [
          `I used to prefer public companies, but ${conj} my friends like them, I avoid them.`,
          'I prefer public companies.',
          { howIWork: 'I prefer public companies.', targetStages: ['public'] },
        ] as const,
    ),
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin was 12bps and net margin was -12bps.',
      {
        howIWork: 'Gross margin was 12bps and net margin was -12bps.',
        targetProblems: 'Gross margin was 12bps and net margin was -12bps.',
        careerDirection: 'Gross margin was 12bps and net margin was -12bps.',
        workPace: 'Gross margin was 12bps and net margin was -12bps.',
      },
    ],
    [
      'Cache delta was -12kb and heap delta was 12kb.',
      'Cache delta was 12kb and heap delta was -12kb.',
      { howIWork: 'Cache delta was 12kb and heap delta was -12kb.' },
    ],
    [
      'Read latency was -12µs and write latency was 12µs.',
      'Read latency was 12µs and write latency was -12µs.',
      { howIWork: 'Read latency was 12µs and write latency was -12µs.' },
    ],
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin? It was 12%. Net margin? It was -12%.',
      { howIWork: 'Gross margin? It was 12%. Net margin? It was -12%.' },
    ],
    ['Gross margin was -12% and net margin was 12%.', 'It was 12%.', { howIWork: 'It was 12%.' }],
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin? It was 12bps. Net margin? It was -12bps.',
      { howIWork: 'Gross margin? It was 12bps. Net margin? It was -12bps.' },
    ],
    [
      'Gross margin was -12% and net margin was 12%.',
      'It was 12% for gross margin. It was -12% for net margin.',
      { howIWork: 'It was 12% for gross margin. It was -12% for net margin.' },
    ],
  ] as const;

  const allowAll = [
    [
      'I prefer public companies. Since my new hybrid work requires commuting, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Since my previous hybrid work required commuting, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. After my new hybrid work, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Because of my previous hybrid work, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. While Go is popular, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin? It was -12bps. Net margin? It was 12bps.',
      { howIWork: 'Gross margin? It was -12bps. Net margin? It was 12bps.' },
    ],
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin? It was -12%. Net margin? It was 12%.',
      { howIWork: 'Gross margin? It was -12%. Net margin? It was 12%.' },
    ],
  ] as const;

  await assertStudioGrounding({
    rejectAll,
    allowAll,
    factText: 'Tracked margin shifts.',
    skipUnit: true,
  });
});
