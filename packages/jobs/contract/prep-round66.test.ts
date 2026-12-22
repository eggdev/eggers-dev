import { expect, test } from 'bun:test';

import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingPolarity from '@repo/jobs/contract/prep-grounding-polarity';
import { hasNumberUnitMismatch } from '@repo/jobs/contract/prep-grounding-units';

const naiveTokenize = (text: string): ReadonlyArray<string> =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

test('Round-66 universal exclusion tails cover coordinated nouns and VP continuations', () => {
  for (const tail of [
    'with no exceptions for any reason or circumstance.',
    'with no exceptions for any reason, condition, or circumstance.',
    'with no exceptions and work remotely.',
    'with no exceptions and build open-source tools.',
    'with no exceptions and never look back.',
    'with no exceptions for anyone or anybody.',
    'with no exceptions or caveats.',
    'with no exceptions and no carve-outs.',
    'under any condition or circumstance.',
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
    'I prefer early-stage companies, and I avoid all companies with no exceptions for any reason or emergency.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions for any reason or special circumstance.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions or accommodations for caregivers.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any time zone.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions or caveats for caregivers.',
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

test('Round-66 chained approx bounds, modal never exceed, and never exceeds polarity guards', () => {
  for (const [src, bad] of [
    ['Latency ≤ about an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency <= about an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency ≤ ~ about an estimated 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency <> 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency must never exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency must never exceed 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency should never exceed 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency never exceeds 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency never exceeds 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency never exceeds 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is never more than 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency has never exceeded 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
  ] as const) {
    expect(hasNumberUnitMismatch(bad, [src])).toBe(true);
    expect(hasNumberUnitMismatch(bad, [src], true)).toBe(true);
  }
  for (const [src, ok] of [
    ['Latency ≤ about an estimated 28 ms at Acme.', 'Latency ≤ about an estimated 28 ms at Acme.'],
    ['Latency ≤ ~ 28 ms at Acme.', 'Latency ≤ ~ 28 ms at Acme.'],
    ['Latency must never exceed 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency never exceeds 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency is never more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency has never exceeded 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ["Latency hasn't exceeded 28 ms at Acme.", 'Latency <= 28 ms at Acme.'],
    ['Margin < minus $ 12 at Acme.', 'Margin < -12 at Acme.'],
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
  expect(
    PrepGroundingPolarity.hasPolarityOrDirectionConflict(
      'It exceeds expectations.',
      ['It never exceeds expectations.'],
      PrepGroundingLex.topicStemsOf,
    ),
  ).toBe(true);
  expect(hasNumberUnitMismatch('Margin <= -12 at Acme.', ['Margin < minus $ 12 at Acme.'])).toBe(
    true,
  );
});

test('Round-66 compound operators, modal never-exceed label veto, and sub-linear hyphen runs', () => {
  const mixed = [
    'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.',
  ];
  for (const op of ['≠%?', '--?', '≠?', '---?', '!=%?', '?!==', '?≠']) {
    expect(hasNumberUnitMismatch(`At Beta${op}my team and I cut latency to 28 ms.`, mixed)).toBe(
      true,
    );
    expect(
      hasNumberUnitMismatch(`At Beta${op}my team and I reduced latency to 46 ms.`, mixed),
    ).toBe(false);
  }

  const base = 'Reduce API latency and increase API throughput.';
  for (const label of [
    '— must never exceed 28 ms',
    '— should never exceed 28 ms',
    '— never exceeds 28 ms',
    '— has never exceeded 28 ms',
    '— must stay ≤ about an estimated 28 ms',
    '≤ about an estimated 28 ms',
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

  for (const size of [49_152, 65_536]) {
    const hyphClaim = `At Beta${'-'.repeat(size)}my team and I cut latency to 28 ms.`;
    const t0 = performance.now();
    expect(hasNumberUnitMismatch(hyphClaim, mixed)).toBe(true);
    expect(performance.now() - t0).toBeLessThan(15);
  }
  const parenHyphen = `At Beta${'('.repeat(16_384)}${'-'.repeat(32_768)}${')'.repeat(16_384)}my team and I cut latency to 28 ms.`;
  const tParen = performance.now();
  expect(hasNumberUnitMismatch(parenHyphen, mixed)).toBe(true);
  expect(performance.now() - tParen).toBeLessThan(20);
});
