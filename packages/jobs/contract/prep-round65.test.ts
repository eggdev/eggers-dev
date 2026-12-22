import { expect, test } from 'bun:test';

import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingPolarity from '@repo/jobs/contract/prep-grounding-polarity';
import { hasNumberUnitMismatch } from '@repo/jobs/contract/prep-grounding-units';

const naiveTokenize = (text: string): ReadonlyArray<string> =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

test('Round-65 modal negated exceed, estimated bounds, and negative currency lookaheads', () => {
  for (const [src, bad] of [
    ['Latency must not exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency must not exceed 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency should not exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency will not exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency may not exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency cannot exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ["Latency won't exceed 28 ms at Acme.", 'Latency > 28 ms at Acme.'],
    ["Latency mustn't exceed 28 ms at Acme.", 'Latency > 28 ms at Acme.'],
    ['Latency is at most an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is over an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is greater than an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is less than an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is at most an estimated 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency ≤ an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Margin ≤ negative $ 12 at Acme.', 'Margin ≥ negative $ 12 at Acme.'],
    ['Margin <= negative $ 12 at Acme.', 'Margin >= negative $ 12 at Acme.'],
    ['Margin < minus $ 12 at Acme.', 'Margin > minus $ 12 at Acme.'],
  ] as const) {
    expect(hasNumberUnitMismatch(bad, [src])).toBe(true);
  }
  for (const [src, ok] of [
    ['Latency must not exceed 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency should not exceed 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency will not exceed 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency may not exceed 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency cannot exceed 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ["Latency won't exceed 28 ms at Acme.", 'Latency <= 28 ms at Acme.'],
    ['Latency is at most an estimated 28 ms at Acme.', 'Latency ≲ 28 ms at Acme.'],
    ['Margin ≤ negative $ 12 at Acme.', 'Margin <= -12 at Acme.'],
  ] as const) {
    expect(hasNumberUnitMismatch(ok, [src])).toBe(false);
    expect(
      PrepGroundingPolarity.hasPolarityOrDirectionConflict(
        ok,
        [src],
        PrepGroundingLex.topicStemsOf,
      ),
    ).toBe(false);
  }
});

test('Round-65 coordinated restrictive exclusions and split-infinitive universal tails', () => {
  for (const tail of [
    'with no exceptions to ever be made.',
    'with no exceptions ever to be made.',
    'with no exceptions ever allowed or ever granted.',
    'with no exceptions at any time or under any circumstances.',
    'with no exceptions for anyone or for anybody.',
  ]) {
    const src = `I used to prefer public companies, but I avoid all companies ${tail}`;
    for (const tok of [PrepGroundingLex.topicStemsOf, naiveTokenize]) {
      expect(
        PrepGroundingPolarity.hasPolarityOrDirectionConflict(
          'I prefer public companies.',
          [src],
          tok,
        ),
      ).toBe(true);
    }
  }
  for (const kept of [
    'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed or ever granted for caregivers.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions allowed or specially granted for caregivers.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed or made for caregivers.',
  ]) {
    for (const tok of [PrepGroundingLex.topicStemsOf, naiveTokenize]) {
      expect(
        PrepGroundingPolarity.hasPolarityOrDirectionConflict(
          'I prefer early-stage companies.',
          [kept],
          tok,
        ),
      ).toBe(false);
    }
  }
});

test('Round-65 !=%? scope split, compound labels, O(N) em-dash labels, and 49K hyphen runs', () => {
  const mixed = ['My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.'];
  for (const op of ['!=%?', '!=%!', '!=%? ', '?!=', '?!==']) {
    expect(hasNumberUnitMismatch(`At Beta${op}my team and I cut latency to 28 ms.`, mixed)).toBe(
      true,
    );
  }
  expect(
    hasNumberUnitMismatch('Gross margin 12%? Cut latency to 28 ms at Acme.', [
      'Gross margin 12%. Cut latency to 28 ms at Acme.',
    ]),
  ).toBe(false);

  const base = 'Reduce API latency and increase API throughput.';
  for (const label of [
    '— approximately equal to 28 ms',
    '— does not exceed 28 ms',
    '— must not exceed 28 ms',
    '— is estimated at 28 ms',
    '— : ≲ 28 ms',
  ]) {
    const src = `${base} Track API latency ${label}.`;
    const claim = 'Increase API throughput and track API latency.';
    expect(hasDirectionConflict(claim, [src], PrepGroundingLex.topicStemsOf)).toBe(true);
    expect(
      InterviewPrepGrounding.isGroundedRoleProblem({
        problem: 'Build reliable APIs.',
        evidence: claim,
        postingSources: ['Build reliable APIs.', src],
        avoidTerms: [],
      }),
    ).toBe(false);
  }

  const dashSrc = `Reduce API latency. ${'— '.repeat(16_384)}28 ms.`;
  const t0 = performance.now();
  expect(
    hasDirectionConflict('Reduce API latency.', [dashSrc], PrepGroundingLex.topicStemsOf),
  ).toBe(false);
  expect(performance.now() - t0).toBeLessThan(80);

  const hyphClaim = `At Beta${'-'.repeat(49_152)}my team and I cut latency to 28 ms.`;
  const t1 = performance.now();
  expect(hasNumberUnitMismatch(hyphClaim, mixed)).toBe(true);
  expect(performance.now() - t1).toBeLessThan(150);
});
