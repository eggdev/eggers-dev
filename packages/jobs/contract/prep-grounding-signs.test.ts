import { expect, test } from 'bun:test';

import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import { hasNumberUnitMismatch } from '@repo/jobs/contract/prep-grounding-units';

const ts = '2026-12-18T16:00:00.000Z';
const meta = { private: false, createdAt: ts, updatedAt: ts };

const bankWithFact = (text: string) =>
  InterviewPrepGrounding.prepGroundBankOf({
    roles: [
      {
        id: 'r1',
        kind: 'job',
        employer: 'Acme',
        title: 'Engineer',
        start: '2022-01',
        end: '',
        ...meta,
      },
    ],
    projects: [
      {
        id: 'p1',
        roleId: 'r1',
        name: 'Margin',
        context: '',
        action: '',
        result: '',
        learning: '',
        ...meta,
      },
    ],
    facts: [{ id: 'f1', projectId: 'p1', text, ...meta }],
    technologies: [],
  });

const checkPrep = (cand: string, src: string) =>
  InterviewPrepGrounding.isGroundedPrepText({
    text: cand,
    factIds: ['f1'],
    bank: bankWithFact(src),
    avoidTerms: [],
    missingTechs: [],
  });

test('signed metrics reject sign flips across units, problem statements, and prep checks while sparing hyphens', () => {
  expect(PrepGroundingLex.numbersIn('Gross margin was -12% and −$5M.')).toEqual(['-12', '-5']);
  expect(PrepGroundingLex.numbersIn('Gross margin was − 12% and negative 3%.')).toEqual([
    '-12',
    '-3',
  ]);
  expect(PrepGroundingLex.numbersIn('Gross margin was - 12% and fell from 20 to - 12%.')).toEqual([
    '-12',
    '20',
    '-12',
  ]);
  for (const range of [
    '$180k - $230k',
    '€80K - €100K',
    '10 - 12 ms',
    '10% - 20%',
    '10 ms - 12 ms',
  ]) {
    expect(PrepGroundingLex.numbersIn(range).every((n) => !n.startsWith('-'))).toBe(true);
  }
  expect(PrepGroundingLex.numbersIn('Requirements:\n- 3+ years running queues\n- 5% SLA')).toEqual([
    '3',
    '5',
  ]);
  expect(
    hasNumberUnitMismatch('3+ years running queues', ['Requirements:\n- 3+ years running queues']),
  ).toBe(false);
  expect(PrepGroundingLex.numbersIn('Served 10-12 ms in sub-12ms since 2022-01.')).toEqual([
    '10',
    '12',
    '12',
    '2022',
    '01',
  ]);

  const mismatchPairs: ReadonlyArray<readonly [string, string]> = [
    ['Gross margin was 12%.', 'Gross margin was -12%.'],
    ['Gross margin was -12%.', 'Gross margin was 12%.'],
    ['Gross margin was 12%.', 'Gross margin was −12%.'],
    ['Gross margin was −12%.', 'Gross margin was 12%.'],
    ['Gross margin was -12%.', 'Gross margin was +12%.'],
    ['Gross margin was +12%.', 'Gross margin was -12%.'],
    ['Gross margin was $12M.', 'Gross margin was -$12M.'],
    ['Gross margin was -$12M.', 'Gross margin was $12M.'],
    ['Gross margin was 12%.', 'Gross margin was negative 12%.'],
    ['Gross margin was negative 12%.', 'Gross margin was 12%.'],
    ['Gross margin was +12%.', 'Gross margin was 12%.'],
    [
      'Gross margin was 12% and net margin was -5%.',
      'Gross margin was -12% and net margin was 5%.',
    ],
    ['Gross margin was -12 ms.', 'Served 10-12 ms latency.'],
    ['Gross margin was -12ms.', 'Built sub-12ms cache.'],
    ['Gross margin was 12%.', 'Gross margin was - 12%.'],
    ['Gross margin was - 12%.', 'Gross margin was 12%.'],
    ['Gross margin was $12M.', 'Gross margin was - $12M.'],
    ['Gross margin was - $12M.', 'Gross margin was $12M.'],
    ['Gross margin was + 12%.', 'Gross margin was 12%.'],
  ];

  for (const [cand, src] of mismatchPairs) {
    expect(hasNumberUnitMismatch(cand, [src], true)).toBe(true);
    expect(
      InterviewPrepGrounding.isGroundedProblemStatement({ problem: cand, postingSources: [src] }),
    ).toBe(false);
    expect(checkPrep(cand, src)).toBe(false);
  }

  const alignedPairs: ReadonlyArray<readonly [string, string]> = [
    ['Gross margin was -12%.', 'Gross margin was -12%.'],
    ['Gross margin was -12%.', 'Gross margin was −12%.'],
    ['Gross margin was −12%.', 'Gross margin was -12%.'],
    ['Gross margin was -$12M.', 'Gross margin was -$12M.'],
    ['Gross margin was +12%.', 'Gross margin was +12%.'],
    ['Gross margin was 12%.', 'Gross margin was +12%.'],
    ['Served 10-12 ms latency.', 'Served 10-12 ms latency.'],
    ['Built 12ms cache.', 'Built sub-12ms cache.'],
    ['Built sub-12ms cache.', 'Built sub-12ms cache.'],
    ['Gross margin was - 12%.', 'Gross margin was -12%.'],
    ['Gross margin was -12%.', 'Gross margin was - 12%.'],
    ['Gross margin was - $12M.', 'Gross margin was -$12M.'],
  ];

  for (const [cand, src] of alignedPairs) {
    expect(hasNumberUnitMismatch(cand, [src], true)).toBe(false);
    expect(
      InterviewPrepGrounding.isGroundedProblemStatement({ problem: cand, postingSources: [src] }),
    ).toBe(true);
    expect(checkPrep(cand, src)).toBe(true);
  }

  expect(PrepGroundingLex.numbersIn('- 3+ years running queues\n+ 5% SLA')).toEqual(['3', '5']);
  expect(PrepGroundingLex.numbersIn('+ 5 years building APIs')).toEqual(['5']);
  expect(PrepGroundingLex.numbersIn('-12bps spread')).toEqual(['-12']);
  expect(PrepGroundingLex.numbersIn('10bps - 12bps')).toEqual(['10', '12']);
  expect(PrepGroundingLex.numbersIn('10µs - 12µs')).toEqual(['10', '12']);
  expect(hasNumberUnitMismatch('3+ years running queues', ['- 3+ years running queues'])).toBe(
    false,
  );
  const mismatchUnits: ReadonlyArray<readonly [string, string]> = [
    [
      'Gross margin was 12bps and net margin was -12bps.',
      'Gross margin was -12bps and net margin was 12bps.',
    ],
    [
      'Cache delta was 12kb and heap delta was -12kb.',
      'Cache delta was -12kb and heap delta was 12kb.',
    ],
    [
      'Read latency was 12µs and write latency was -12µs.',
      'Read latency was -12µs and write latency was 12µs.',
    ],
    [
      'Gross margin? It was 12%. Net margin? It was -12%.',
      'Gross margin was -12% and net margin was 12%.',
    ],
    [
      'It was 12% for gross margin. It was -12% for net margin.',
      'Gross margin was -12% and net margin was 12%.',
    ],
    [
      'Gross margin? The margin was 12%. Net margin? The margin was -12%.',
      'Gross margin was -12% and net margin was 12%.',
    ],
    [
      'Gross margin? The margin was 12bps. Net margin? The margin was -12bps.',
      'Gross margin was -12bps and net margin was 12bps.',
    ],
  ];
  for (const [cand, src] of mismatchUnits) {
    expect(hasNumberUnitMismatch(cand, [src], true)).toBe(true);
    expect(
      InterviewPrepGrounding.isGroundedProblemStatement({ problem: cand, postingSources: [src] }),
    ).toBe(false);
    expect(checkPrep(cand, src)).toBe(false);
  }
  for (const [cand, src] of [
    ['It was 12%.', 'Gross margin was -12% and net margin was 12%.'],
    ['It was 12bps.', 'Gross margin was -12bps and net margin was 12bps.'],
  ] as const) {
    expect(hasNumberUnitMismatch(cand, [src], false)).toBe(true);
    expect(hasNumberUnitMismatch(cand, [src], true)).toBe(true);
    expect(
      InterviewPrepGrounding.isGroundedProblemStatement({ problem: cand, postingSources: [src] }),
    ).toBe(false);
    expect(checkPrep(cand, src)).toBe(false);
  }
  expect(
    hasNumberUnitMismatch(
      'Gross margin? It was -12 bps. Net margin? It was 12 bps.',
      ['Gross margin was -12bps and net margin was 12bps.'],
      true,
    ),
  ).toBe(false);
  for (const [cand, src] of [
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin was -12bps and net margin was 12bps.',
    ],
    [
      'Gross margin? It was -12bps. Net margin? It was 12bps.',
      'Gross margin was -12bps and net margin was 12bps.',
    ],
    [
      'Gross margin? It was -12%. Net margin? It was 12%.',
      'Gross margin was -12% and net margin was 12%.',
    ],
    [
      'Gross margin? Well, it was -12%. Net margin? Well, it was 12%.',
      'Gross margin was -12% and net margin was 12%.',
    ],
    [
      'Gross margin? The margin was -12%. Net margin? The margin was 12%.',
      'Gross margin was -12% and net margin was 12%.',
    ],
    [
      'Gross margin? The margin was -12bps. Net margin? The margin was 12bps.',
      'Gross margin was -12bps and net margin was 12bps.',
    ],
    [
      'It was -12% for gross margin. It was 12% for net margin.',
      'Gross margin was -12% and net margin was 12%.',
    ],
    [
      'Read latency was -12µs and write latency was 12µs.',
      'Read latency was -12µs and write latency was 12µs.',
    ],
  ] as const) {
    expect(hasNumberUnitMismatch(cand, [src], true)).toBe(false);
    expect(
      InterviewPrepGrounding.isGroundedProblemStatement({ problem: cand, postingSources: [src] }),
    ).toBe(true);
    expect(checkPrep(cand, src)).toBe(true);
  }

  for (const [cand, src] of [
    [
      'US margin? The margin was 12%. UK margin? The margin was -12%.',
      'US margin was -12% and UK margin was 12%.',
    ],
    [
      'US margin? The margin was 12bps. UK margin? The margin was -12bps.',
      'US margin was -12bps and UK margin was 12bps.',
    ],
    [
      '2024 margin? The margin was 12%. 2025 margin? The margin was -12%.',
      '2024 margin was -12% and 2025 margin was 12%.',
    ],
    [
      '2024 margin? The margin was 12bps. 2025 margin? The margin was -12bps.',
      '2024 margin was -12bps and 2025 margin was 12bps.',
    ],
    [
      'In 2024, margin was 12% and in 2025, margin was -12%.',
      'In 2024, margin was -12% and in 2025, margin was 12%.',
    ],
    ...(
      [
        'The margin was 12% in the US. The margin was -12% in the UK.',
        'The margin was 12% (in the US). The margin was -12% (in the UK).',
        'The margin was 12% (US). The margin was -12% (UK).',
        'The margin was 12%, in the US. The margin was -12%, in the UK.',
        'The margin was 12% — in the US. The margin was -12% — in the UK.',
        'The margin was 12% — US. The margin was -12% — UK.',
        'The margin was 12%, US. The margin was -12%, UK.',
      ] as const
    ).map((c) => [c, 'US margin was -12% and UK margin was 12%.'] as const),
    [
      'The margin was 12%, in 2024. The margin was -12%, in 2025.',
      '2024 margin was -12% and 2025 margin was 12%.',
    ],
    ['The margin was 12% in the US.', 'The margin was -12% in the US. In the UK, it was 12%.'],
    [
      'The margin was 12bps in the US. The margin was -12bps in the UK.',
      'US margin was -12bps and UK margin was 12bps.',
    ],
    [
      'The margin was 12% in Q1. The margin was -12% in Q2.',
      'Q1 margin was -12% and Q2 margin was 12%.',
    ],
    [
      'US margin was 12% and UK margin was -12%.',
      'The margin was -12% in the US and 12% in the UK.',
    ],
    ['1H margin was 12% and 2H margin was -12%.', '1H margin was -12% and 2H margin was 12%.'],
    ['Q1 margin was 12% and Q2 margin was -12%.', 'Q1 margin was -12% and Q2 margin was 12%.'],
    ['Pipeline latency was 2h and p99 was 1h.', 'Pipeline latency was 1h and p99 was 2h.'],
    [
      'The margin was 12%: Q1. The margin was -12%: Q2.',
      'Q1 margin was -12% and Q2 margin was 12%.',
    ],
    [
      'The margin was 12%, in the US, last quarter.',
      'Last quarter, US margin was -12% and UK margin was 12%.',
    ],
  ] as const) {
    expect(hasNumberUnitMismatch(cand, [src], true)).toBe(true);
    expect(hasNumberUnitMismatch(cand, [src], false)).toBe(true);
    expect(
      InterviewPrepGrounding.isGroundedProblemStatement({ problem: cand, postingSources: [src] }),
    ).toBe(false);
    expect(checkPrep(cand, src)).toBe(false);
  }
  for (const [cand, src] of [
    [
      'US margin? The margin was -12%. UK margin? The margin was 12%.',
      'US margin was -12% and UK margin was 12%.',
    ],
    [
      'US margin? The margin was -12bps. UK margin? The margin was 12bps.',
      'US margin was -12bps and UK margin was 12bps.',
    ],
    [
      '2024 margin? The margin was -12%. 2025 margin? The margin was 12%.',
      '2024 margin was -12% and 2025 margin was 12%.',
    ],
    [
      '2024 margin? The margin was -12bps. 2025 margin? The margin was 12bps.',
      '2024 margin was -12bps and 2025 margin was 12bps.',
    ],
    [
      'In 2024, margin was -12% and in 2025, margin was 12%.',
      'Margin was -12% in 2024 and 12% in 2025.',
    ],
    ...(
      [
        'The margin was -12% in the US. The margin was 12% in the UK.',
        'The margin was -12% (in the US). The margin was 12% (in the UK).',
        'The margin was -12% (US). The margin was 12% (UK).',
        'The margin was -12%, in the US. The margin was 12%, in the UK.',
        'The margin was -12% — in the US. The margin was 12% — in the UK.',
        'The margin was -12% — US. The margin was 12% — UK.',
        'The margin was -12%, US. The margin was 12%, UK.',
      ] as const
    ).map((c) => [c, 'US margin was -12% and UK margin was 12%.'] as const),
    [
      'The margin was -12%, in 2024. The margin was 12%, in 2025.',
      '2024 margin was -12% and 2025 margin was 12%.',
    ],
    ['The margin was 12% in the UK.', 'The margin was -12% in the US. In the UK, it was 12%.'],
    [
      'The margin was -12bps in the US. The margin was 12bps in the UK.',
      'US margin was -12bps and UK margin was 12bps.',
    ],
    [
      'The margin was -12% in Q1. The margin was 12% in Q2.',
      'Q1 margin was -12% and Q2 margin was 12%.',
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was -12% in the US and 12% in the UK.',
    ],
    ['1H margin was -12% and 2H margin was 12%.', '1H margin was -12% and 2H margin was 12%.'],
    ['Q1 margin was -12% and Q2 margin was 12%.', 'Q1 margin was -12% and Q2 margin was 12%.'],
    ['Pipeline latency was 1h and p99 was 2h.', 'Pipeline latency was 1h and p99 was 2h.'],
    [
      'The margin was -12%: Q1. The margin was 12%: Q2.',
      'Q1 margin was -12% and Q2 margin was 12%.',
    ],
    [
      'The margin was -12%, in the US, last quarter.',
      'Last quarter, US margin was -12% and UK margin was 12%.',
    ],
    [
      'Cut tail p99 latency to 28 ms across 4 regions at Acme Cloud.',
      'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions.',
    ],
    [
      'Cut tail p99 latency to 28 ms across 4 regions (at Acme Cloud).',
      'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions.',
    ],
    [
      'Gross margin? The margin was -12%. Net margin? The margin was 12%.',
      'For us, gross margin was -12% and net margin was 12%.',
    ],
  ] as const) {
    expect(hasNumberUnitMismatch(cand, [src], true)).toBe(false);
    expect(
      InterviewPrepGrounding.isGroundedProblemStatement({ problem: cand, postingSources: [src] }),
    ).toBe(true);
    expect(checkPrep(cand, src)).toBe(true);
  }
  expect(
    hasNumberUnitMismatch(
      'Cut tail p99 latency to 28 ms across 4 regions (at Acme Cloud).',
      ['Cut tail p99 latency from 120 ms to 28 ms across 4 regions.'],
      false,
    ),
  ).toBe(false);
});

test('multi-comma and decimal numbers stay one occurrence for number-unit grounding', () => {
  const millionOccs = PrepGroundingLex.clauseNumberOccurrencesOf(
    'Saved $1,200,000 in infra and cut p99 to 1,000,000 ms ($1,200.50 budget).',
  );
  expect(millionOccs.map((occ) => occ.digits)).toEqual(['1200000', '1000000', '1200.50']);
  expect(millionOccs[1]?.aliasPairs).toContain('1000000|ms');

  expect(
    hasNumberUnitMismatch('Saved $1200000 in infra.', ['Saved $1,200,000 in infra.'], true),
  ).toBe(false);
  expect(
    hasNumberUnitMismatch(
      'Saved $1,200 in infra.',
      ['Saved $1,200,000 in infra and served 1,200 users.'],
      true,
    ),
  ).toBe(true);
});
