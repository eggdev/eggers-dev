import { expect, test } from 'bun:test';

import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingPolarity from '@repo/jobs/contract/prep-grounding-polarity';
import { hasNumberUnitMismatch } from '@repo/jobs/contract/prep-grounding-units';

const naiveTokenize = (text: string): ReadonlyArray<string> =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

test('Round-64 approximate bounds, verbal comparators, colons, parens, and spaced signed currencies', () => {
  for (const [src, bad] of [
    ['Latency is not more than about 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is not more than about 28 ms at Acme.', 'Latency is about 28 ms at Acme.'],
    [
      'Latency is not more than about 28 ms at Acme.',
      'Latency is not less than about 28 ms at Acme.',
    ],
    ['Latency is not more than approximately 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is not more than roughly 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is not more than ~ 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is not more than ≈ 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is not less than about 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    [
      'Latency is not less than approximately 28 ms at Acme.',
      'Latency is less than about 28 ms at Acme.',
    ],
    ["Latency isn't more than roughly 28 ms at Acme.", 'Latency ≈ 28 ms at Acme.'],
    ['Latency is not more than nearly 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is not more than about 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency is greater than or equal to 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency is less than or equal to 28 ms at Acme.', 'Latency is 28 ms at Acme.'],
    ['Latency was greater than or equal to 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency was less than or equal to 28 ms at Acme.', 'Latency is 28 ms at Acme.'],
    ['Latency higher than or equal to 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency exceeds 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency exceeded 28 ms at Acme.', 'Latency = 28 ms at Acme.'],
    ["Latency doesn't exceed 28 ms at Acme.", 'Latency 28 ms at Acme.'],
    ['Latency is less than or equal to about 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is greater than or equal to roughly 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is approximately equal to 28 ms at Acme.', 'Latency is 28 ms at Acme.'],
    ['Latency an estimated 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency is estimated at 28 ms at Acme.', 'Latency is 28 ms at Acme.'],
    ['Latency greater than: 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency ≤: 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency greater than (28 ms) at Acme.', 'Latency 28 ms at Acme.'],
    ['Margin ≤−$ 12 at Acme.', 'Margin ≥−$ 12 at Acme.'],
    ['Margin ≤− $ 12 at Acme.', 'Margin ≥− $ 12 at Acme.'],
    ['Margin ≤−$\u00A012 at Acme.', 'Margin ≥−$\u00A012 at Acme.'],
    ['Margin ≤−€ 12 at Acme.', 'Margin ≥−€ 12 at Acme.'],
    ['Margin ≤−£ 12 at Acme.', 'Margin ≥−£ 12 at Acme.'],
    ['Margin ≤−¥ 12 at Acme.', 'Margin ≥−¥ 12 at Acme.'],
    ['Margin ≤−$ 12 at Acme.', 'Margin 12 at Acme.'],
    ['Margin ≲−12% at Acme.', 'Margin ≥−12% at Acme.'],
    ['Margin ≳−12% at Acme.', 'Margin ≥−12% at Acme.'],
    ['Margin ≳−$ 12 at Acme.', 'Margin ≥−$ 12 at Acme.'],
    ['Margin ≳−  $12 at Acme.', 'Margin ≥−  $12 at Acme.'],
  ] as const) {
    expect(hasNumberUnitMismatch(bad, [src])).toBe(true);
  }
  for (const [src, ok] of [
    [
      'Latency is not more than about 28 ms at Acme.',
      'Latency is not more than roughly 28 ms at Acme.',
    ],
    ['Latency is not more than about 28 ms at Acme.', 'Latency <= ~ 28 ms at Acme.'],
    ['Latency is not less than about 28 ms at Acme.', 'Latency >= ~ 28 ms at Acme.'],
    ['Latency is greater than or equal to 28 ms at Acme.', 'Latency >= 28 ms at Acme.'],
    ['Latency is less than or equal to 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency exceeds 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ["Latency doesn't exceed 28 ms at Acme.", 'Latency <= 28 ms at Acme.'],
    ['Latency is approximately equal to 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency is estimated at 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency greater than: 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Margin ≤−$ 12 at Acme.', 'Margin <= -$12 at Acme.'],
    ['Margin ≤−€ 12 at Acme.', 'Margin <= -12 at Acme.'],
    ['Margin ≲−12% at Acme.', 'Margin ≲-12% at Acme.'],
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

test('Round-64 universal exclusions with intervening adverbs, infinitives, and gerunds', () => {
  for (const tail of [
    'with no exceptions ever allowed.',
    'with no exceptions whatsoever allowed.',
    'with no exceptions to be made.',
    'with no exceptions to be ever made.',
    'without exception ever granted.',
    'without any exceptions being made.',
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
    'I prefer early-stage companies, and I avoid all companies with no exceptions to be made for caregivers.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed for caregivers.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any time zone.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any case of emergency.',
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

test('Round-64 mixed-punctuation operators, compound metric labels, and O(N) extra-metric pruning', () => {
  const mixed = ['My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.'];
  for (const op of [
    '?!=',
    '?!==',
    '@!=',
    '!==!',
    '!@==',
    '===!',
    '!===!',
    '!==?',
    '**!=',
    '<<!=',
    '//!=',
  ]) {
    expect(hasNumberUnitMismatch(`At Beta${op}my team and I cut latency to 28 ms.`, mixed)).toBe(
      true,
    );
  }
  expect(
    hasNumberUnitMismatch(
      'What?! Cut latency to 28 ms at Acme. Why?? Keep latency at 46 ms at Beta.',
      ['Cut latency to 28 ms at Acme. Keep latency at 46 ms at Beta.'],
    ),
  ).toBe(false);

  const base = 'Reduce API latency and increase API throughput.';
  for (const label of [
    '— : ≲ 28 ms',
    '— approx. 28 ms',
    '— plus or minus 28 ms',
    '— plus-minus 28 ms',
    '— plus/minus 28 ms',
    '— is greater than or equal to 28 ms',
  ]) {
    const src = `${base} Track API latency ${label}.`;
    for (const claim of [
      'Increase API throughput and track API latency.',
      `Increase API throughput and track API latency ${label}.`,
    ]) {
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
  }

  let extra = '';
  for (let i = 0; extra.length < 32_768; i += 1) {
    extra += `Latency 1 ms, ${10_000 + i} ms. Latency 2 ms, ${20_000 + i} ms. `;
  }
  const t0 = performance.now();
  expect(hasNumberUnitMismatch('Latency 1 ms, 2 ms.', [extra.slice(0, 32_768)])).toBe(true);
  expect(performance.now() - t0).toBeLessThan(120);

  let freq2 = '';
  for (let i = 0; freq2.length < 32_768; i += 1) {
    const k = Math.floor(i / 2);
    freq2 += `Latency 1 ms, ${10_000 + k} ms. Latency 2 ms, ${20_000 + k} ms. `;
  }
  const t1 = performance.now();
  expect(hasNumberUnitMismatch('Latency 1 ms, 2 ms.', [freq2.slice(0, 32_768)])).toBe(true);
  expect(performance.now() - t1).toBeLessThan(150);
});
