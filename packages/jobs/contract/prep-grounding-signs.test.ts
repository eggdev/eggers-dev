import { expect, test } from 'bun:test';

import {
  isGroundedPrepText,
  isGroundedProblemStatement,
  prepGroundBankOf,
} from '@repo/jobs/contract/interview-prep-grounding';
import { hasNumberUnitMismatch, numbersIn } from '@repo/jobs/contract/prep-grounding-units';

const ts = '2026-12-18T16:00:00.000Z';
const meta = { private: false, createdAt: ts, updatedAt: ts };

const bankWithFact = (text: string) =>
  prepGroundBankOf({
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
  isGroundedPrepText({
    text: cand,
    factIds: ['f1'],
    bank: bankWithFact(src),
    avoidTerms: [],
    missingTechs: [],
  });

test('signed metrics reject sign flips across units, problem statements, and prep checks while sparing hyphens', () => {
  expect(numbersIn('Gross margin was -12% and −$5M.')).toEqual(['-12', '-5']);
  expect(numbersIn('Gross margin was − 12% and negative 3%.')).toEqual(['-12', '-3']);
  expect(numbersIn('Gross margin was - 12% and fell from 20 to - 12%.')).toEqual([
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
    expect(numbersIn(range).every((n) => !n.startsWith('-'))).toBe(true);
  }
  expect(numbersIn('Requirements:\n- 3+ years running queues\n- 5% SLA')).toEqual(['3', '5']);
  expect(
    hasNumberUnitMismatch('3+ years running queues', ['Requirements:\n- 3+ years running queues']),
  ).toBe(false);
  expect(numbersIn('Served 10-12 ms in sub-12ms since 2022-01.')).toEqual([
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
    expect(isGroundedProblemStatement({ problem: cand, postingSources: [src] })).toBe(false);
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
    expect(isGroundedProblemStatement({ problem: cand, postingSources: [src] })).toBe(true);
    expect(checkPrep(cand, src)).toBe(true);
  }
});
