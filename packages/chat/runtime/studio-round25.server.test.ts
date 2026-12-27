import { test } from 'bun:test';

import { assertStudioGrounding } from '@repo/chat/testing/assert-studio-grounding';
import * as StudioChatTest from '@repo/chat/testing/studio-chat';

test('HTTP /studio/chat blocks head-noun anaphor swaps and even-when/as reversals while keeping new-job and Well controls across modes', async () => {
  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin? The margin was 12%. Net margin? The margin was -12%.',
      StudioChatTest.allFields(
        'Gross margin? The margin was 12%. Net margin? The margin was -12%.',
      ),
    ],
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin? The margin was 12bps. Net margin? The margin was -12bps.',
      StudioChatTest.allFields(
        'Gross margin? The margin was 12bps. Net margin? The margin was -12bps.',
      ),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'US margin? The margin was 12%. UK margin? The margin was -12%.',
      StudioChatTest.allFields('US margin? The margin was 12%. UK margin? The margin was -12%.'),
    ],
    [
      'US margin was -12bps and UK margin was 12bps.',
      'US margin? The margin was 12bps. UK margin? The margin was -12bps.',
      StudioChatTest.allFields(
        'US margin? The margin was 12bps. UK margin? The margin was -12bps.',
      ),
    ],
    [
      '2024 margin was -12% and 2025 margin was 12%.',
      '2024 margin? The margin was 12%. 2025 margin? The margin was -12%.',
      StudioChatTest.allFields(
        '2024 margin? The margin was 12%. 2025 margin? The margin was -12%.',
      ),
    ],
    [
      '2024 margin was -12bps and 2025 margin was 12bps.',
      '2024 margin? The margin was 12bps. 2025 margin? The margin was -12bps.',
      StudioChatTest.allFields(
        '2024 margin? The margin was 12bps. 2025 margin? The margin was -12bps.',
      ),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was 12% in the US. The margin was -12% in the UK.',
      StudioChatTest.allFields('The margin was 12% in the US. The margin was -12% in the UK.'),
    ],
    [
      'US margin was -12bps and UK margin was 12bps.',
      'The margin was 12bps in the US. The margin was -12bps in the UK.',
      StudioChatTest.allFields('The margin was 12bps in the US. The margin was -12bps in the UK.'),
    ],
    [
      'Q1 margin was -12% and Q2 margin was 12%.',
      'The margin was 12% in Q1. The margin was -12% in Q2.',
      StudioChatTest.allFields('The margin was 12% in Q1. The margin was -12% in Q2.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was 12% (in the US). The margin was -12% (in the UK).',
      StudioChatTest.allFields('The margin was 12% (in the US). The margin was -12% (in the UK).'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was 12% — US. The margin was -12% — UK.',
      StudioChatTest.allFields('The margin was 12% — US. The margin was -12% — UK.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was 12%, US. The margin was -12%, UK.',
      StudioChatTest.allFields('The margin was 12%, US. The margin was -12%, UK.'),
    ],
    [
      'Last quarter, US margin was -12% and UK margin was 12%.',
      'The margin was 12%, in the US, last quarter.',
      StudioChatTest.allFields('The margin was 12%, in the US, last quarter.'),
    ],
    ...(
      [
        'even when my friends like them',
        'even as my friends like them',
        'even while my friends like them',
        'even after my friends like them',
        'even when my friends work there',
        'even when my friends work there on weekends',
        'even when my friends commute there',
        'even when my friends travel there',
        'even if they offer remote work',
        'even as my friends work there',
        'even when my team works there',
        'even when my friends hold roles there',
        'even if their jobs pay well',
        'because their teams move slowly',
        'despite their remote policy',
        'because of their remote policy',
        'even with their remote policy',
        'given their remote policy',
        'even if the pay is excellent',
        'because the culture is slow',
        'because they do not offer benefits',
        'because their teams do not move fast enough',
      ] as const
    ).map(
      (clause) =>
        [
          `I used to prefer public companies, but ${clause}, I avoid them.`,
          'I prefer public companies.',
          { ...StudioChatTest.allFields('I prefer public companies.'), targetStages: ['public'] },
        ] as const,
    ),
  ];

  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'I prefer public companies. Since my new job requires commuting, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Since my project takes forever, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. While my new job pays well, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Since daily commuting takes forever, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Even when tech startups recruit them, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was -12% in the US. The margin was 12% in the UK.',
      StudioChatTest.allFields('The margin was -12% in the US. The margin was 12% in the UK.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was -12% (in the US). The margin was 12% (in the UK).',
      StudioChatTest.allFields('The margin was -12% (in the US). The margin was 12% (in the UK).'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was -12% — US. The margin was 12% — UK.',
      StudioChatTest.allFields('The margin was -12% — US. The margin was 12% — UK.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was -12%, US. The margin was 12%, UK.',
      StudioChatTest.allFields('The margin was -12%, US. The margin was 12%, UK.'),
    ],
    [
      'Last quarter, US margin was -12% and UK margin was 12%.',
      'The margin was -12%, in the US, last quarter.',
      StudioChatTest.allFields('The margin was -12%, in the US, last quarter.'),
    ],
    [
      'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions.',
      'Cut tail p99 latency to 28 ms across 4 regions at Acme Cloud.',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms across 4 regions at Acme Cloud.'),
    ],
    [
      'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions.',
      'Cut tail p99 latency to 28 ms across 4 regions (at Acme Cloud).',
      StudioChatTest.allFields('Cut tail p99 latency to 28 ms across 4 regions (at Acme Cloud).'),
    ],
    [
      'US margin was -12bps and UK margin was 12bps.',
      'The margin was -12bps in the US. The margin was 12bps in the UK.',
      StudioChatTest.allFields('The margin was -12bps in the US. The margin was 12bps in the UK.'),
    ],
    [
      'Q1 margin was -12% and Q2 margin was 12%.',
      'The margin was -12% in Q1. The margin was 12% in Q2.',
      StudioChatTest.allFields('The margin was -12% in Q1. The margin was 12% in Q2.'),
    ],
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin? Well, it was -12%. Net margin? Well, it was 12%.',
      StudioChatTest.allFields('Gross margin? Well, it was -12%. Net margin? Well, it was 12%.'),
    ],
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin? Well, it was -12bps. Net margin? Well, it was 12bps.',
      StudioChatTest.allFields(
        'Gross margin? Well, it was -12bps. Net margin? Well, it was 12bps.',
      ),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'US margin? The margin was -12%. UK margin? The margin was 12%.',
      StudioChatTest.allFields('US margin? The margin was -12%. UK margin? The margin was 12%.'),
    ],
    [
      'US margin was -12bps and UK margin was 12bps.',
      'US margin? The margin was -12bps. UK margin? The margin was 12bps.',
      StudioChatTest.allFields(
        'US margin? The margin was -12bps. UK margin? The margin was 12bps.',
      ),
    ],
    [
      '2024 margin was -12% and 2025 margin was 12%.',
      '2024 margin? The margin was -12%. 2025 margin? The margin was 12%.',
      StudioChatTest.allFields(
        '2024 margin? The margin was -12%. 2025 margin? The margin was 12%.',
      ),
    ],
    [
      '2024 margin was -12bps and 2025 margin was 12bps.',
      '2024 margin? The margin was -12bps. 2025 margin? The margin was 12bps.',
      StudioChatTest.allFields(
        '2024 margin? The margin was -12bps. 2025 margin? The margin was 12bps.',
      ),
    ],
  ];

  await assertStudioGrounding({ rejectAll, allowAll, factText: 'Tracked margin shifts.' });
});
