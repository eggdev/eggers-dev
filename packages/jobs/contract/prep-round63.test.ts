import { expect, test } from 'bun:test';

import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingPolarity from '@repo/jobs/contract/prep-grounding-polarity';
import { hasNumberUnitMismatch } from '@repo/jobs/contract/prep-grounding-units';

const naiveTokenize = (text: string): ReadonlyArray<string> =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

test('Round-63 universal exclusions and restrictive controls', () => {
  for (const tail of [
    'with no exceptions allowed.',
    'with no exceptions granted.',
    'without exceptions allowed.',
    'without exceptions granted.',
    'with no exceptions allowed under any circumstances.',
    'with no exceptions granted at any time.',
    'with no exceptions whatsoever for anyone.',
    'with no exceptions allowed whatsoever.',
    'with no exceptions granted whatsoever.',
    'with no exceptions granted to anyone.',
    'with no exceptions allowed, ever.',
    'with no exceptions at all for anyone.',
    'with no exceptions for anyone at all times.',
    'with no exceptions for anyone at any point in time.',
    'without exceptions for anyone at all times.',
    'with no exceptions for anyone at any time: period.',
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
    'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any time zone.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any case of emergency.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone on any type of medical leave.',
    'I prefer early-stage companies, and I avoid all companies under any medical conditions.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions allowed for caregivers.',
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

test('Round-63 Unicode minus comparisons, verbal bounds, and copular comparatives', () => {
  for (const [src, bad] of [
    ['Margin ≤−12% at Acme.', 'Margin ≥−12% at Acme.'],
    ['Margin ≤−$12 at Acme.', 'Margin ≥−$12 at Acme.'],
    ['Margin ≤$−12 at Acme.', 'Margin ≥$−12 at Acme.'],
    ['Margin ≢−$12 at Acme.', 'Margin ≥−$12 at Acme.'],
    ['Margin ≲−12% at Acme.', 'Margin ≥−12% at Acme.'],
    ['Margin ≠−12% at Acme.', 'Margin ≥−12% at Acme.'],
    ['Margin ≈−12% at Acme.', 'Margin ≥−12% at Acme.'],
    ['Margin ≥−12% at Acme.', 'Margin ≤−12% at Acme.'],
    ['Margin ±−12% at Acme.', 'Margin ≥−12% at Acme.'],
    ['Margin ≡−12% at Acme.', 'Margin ≥−12% at Acme.'],
    ['Latency greater than 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency higher than 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency lower than 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency fewer than 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency approx 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency approx. 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency approximately 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency about 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency roughly 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency around 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency nearly 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency almost 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency circa 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency plus-minus 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency plus or minus 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency plus/minus 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency exceeding 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency not exceeding 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency at or below 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency is not more than 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency is not more than 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
  ] as const) {
    expect(hasNumberUnitMismatch(bad, [src])).toBe(true);
  }
  for (const [src, ok] of [
    ['Latency greater than 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency higher than 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency lower than 28 ms at Acme.', 'Latency < 28 ms at Acme.'],
    ['Latency fewer than 28 ms at Acme.', 'Latency < 28 ms at Acme.'],
    ['Latency approx. 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency about 28 ms at Acme.', 'Latency ~ 28 ms at Acme.'],
    ['Latency plus-minus 28 ms at Acme.', 'Latency ± 28 ms at Acme.'],
    ['Latency plus or minus 28 ms at Acme.', 'Latency ± 28 ms at Acme.'],
    ['Latency at or below 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency at or above 28 ms at Acme.', 'Latency >= 28 ms at Acme.'],
    ['Latency not exceeding 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency is not more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency was not more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency is not less than 28 ms at Acme.', 'Latency >= 28 ms at Acme.'],
    ["Latency isn't more than 28 ms at Acme.", 'Latency <= 28 ms at Acme.'],
    ["Latency wasn't less than 28 ms at Acme.", 'Latency >= 28 ms at Acme.'],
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
      'I am a junior engineer.',
      ['I am not more than a junior engineer.'],
      PrepGroundingLex.topicStemsOf,
    ),
  ).toBe(true);
});

test('Round-63 compound operators, metric-label vetoes, neutral actions, and conflicting-group O(N)', () => {
  const mixed = ['My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.'];
  for (const op of [
    '@==',
    '!===',
    '??==',
    '???==',
    '!!!==',
    '???===',
    '**==',
    '***==',
    '<<==',
    '>>==',
    '///==',
    '&&==',
    '|||==',
    '≤−',
  ]) {
    expect(hasNumberUnitMismatch(`At Beta${op}my team and I cut latency to 28 ms.`, mixed)).toBe(
      true,
    );
  }
  const base = 'Reduce API latency and increase API throughput.';
  for (const label of [
    '— ≲ 28 ms',
    '— ≳ 28 ms',
    '— ≡ 28 ms',
    '— ∓ 28 ms',
    '— within 28 ms',
    ': ≲ 28 ms',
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
  for (const v of [
    'trace',
    'log',
    'profile',
    'graph',
    'map',
    'chart',
    'plot',
    'study',
    'probe',
    'model',
    'sample',
    'randomise',
    'authorise',
    'beautify',
    'analyze',
    'analyse',
  ]) {
    const src = `${base} I monitor API throughput and ${v} API latency.`;
    const claim = `Increase API throughput and ${v} API latency.`;
    expect(hasDirectionConflict(claim, [src], PrepGroundingLex.topicStemsOf)).toBe(false);
  }
  for (const n of [
    'Record',
    'Display',
    'Report',
    'Test',
    'Monitor',
    'Cache',
    'Model',
    'Sample',
    'Spotify',
    'Shopify',
    'Midsize',
    'Oversize',
    'Noise',
    'Promise',
    'Surprise',
    'Exercise',
  ]) {
    const src = `${base} ${n} API latency.`;
    const claim = `Increase API throughput and ${n.toLowerCase()} API latency.`;
    expect(hasDirectionConflict(claim, [src], PrepGroundingLex.topicStemsOf)).toBe(true);
  }
  const rep = 'Latency 1 ms. Latency 2 ms. '.repeat(1170);
  const t0 = performance.now();
  expect(hasNumberUnitMismatch('Latency 1 ms, 2 ms.', [rep])).toBe(true);
  expect(performance.now() - t0).toBeLessThan(60);
});
