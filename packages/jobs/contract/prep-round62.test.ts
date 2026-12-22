import { expect, test } from 'bun:test';

import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingPolarity from '@repo/jobs/contract/prep-grounding-polarity';
import { hasNumberUnitMismatch } from '@repo/jobs/contract/prep-grounding-units';
import * as TriageScoring from '@repo/jobs/service/triage-scoring';

const naiveTokenize = (text: string): ReadonlyArray<string> =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

test('Round-62 signed comparisons, exact-vs-bound, and no-more-than polarity', () => {
  const rejectPairs: ReadonlyArray<readonly [string, string]> = [
    ['Margin ≤-12% at Acme.', 'Margin ≥-12% at Acme.'],
    ['Margin ≤+12% at Acme.', 'Margin ≥+12% at Acme.'],
    ['Margin =-12% at Acme.', 'Margin !=-12% at Acme.'],
    ['Margin <-12% at Acme.', 'Margin >-12% at Acme.'],
    ['Latency < 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency ≤ 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency ≥ 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency > 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency <> 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency = 28 ms at Acme.', 'Latency !== 28 ms at Acme.'],
    ['Latency:<28 ms at Acme.', 'Latency:28 ms at Acme.'],
  ];
  for (const [src, bad] of rejectPairs) {
    expect(hasNumberUnitMismatch(bad, [src])).toBe(true);
  }
  const allowPairs: ReadonlyArray<readonly [string, string]> = [
    ['Latency = 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency 28 ms at Acme.', 'Latency = 28 ms at Acme.'],
    ['Cut latency to 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Latency no more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Latency no less than 28 ms at Acme.', 'Latency >= 28 ms at Acme.'],
    ['Margin -$12 at Acme.', 'Margin -$12 at Acme.'],
    ['Margin <= -$12 at Acme.', 'Margin <= -$12 at Acme.'],
  ];
  for (const [src, ok] of allowPairs) {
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
      'I prefer public companies.',
      ['I have no interest in public companies.'],
      PrepGroundingLex.topicStemsOf,
    ),
  ).toBe(true);
});

test('Round-62 unbounded universal exclusions and restrictive modifiers', () => {
  const longPad = ' '.repeat(130);
  for (const excl of [
    'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any time under any circumstances whatsoever.',
    `I used to prefer public companies, but I avoid all companies with no exceptions${longPad}for anyone at any time under any circumstances.`,
    'I used to prefer public companies, but I avoid all companies under any conceivable circumstances whatsoever.',
  ]) {
    for (const tok of [PrepGroundingLex.topicStemsOf, naiveTokenize]) {
      expect(
        PrepGroundingPolarity.hasPolarityOrDirectionConflict(
          'I prefer public companies.',
          [excl],
          tok,
        ),
      ).toBe(true);
    }
  }
  for (const kept of [
    'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any medical emergency situation.',
    'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone on any type of medical leave.',
    'I prefer early-stage companies, and I avoid all companies under any medical conditions.',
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

test('Round-62 metric-label veto, neutral verbs, and noun false positives', () => {
  const base = 'Reduce API latency and increase API throughput.';
  for (const [src, claim] of [
    [`${base} Track API latency — ≤ 28 ms.`, 'Increase API throughput and track API latency.'],
    [`${base} Track API latency — <=28 ms.`, 'Increase API throughput and track API latency.'],
    [`${base} Track API latency — ~ 28 ms.`, 'Increase API throughput and track API latency.'],
    [`${base} Track API latency: 28 ms.`, 'Increase API throughput and track API latency: 28 ms.'],
    [
      `${base} Track API latency = 28 ms.`,
      'Increase API throughput and track API latency = 28 ms.',
    ],
    [
      `${base} Track API latency (28 ms).`,
      'Increase API throughput and track API latency (28 ms).',
    ],
    [
      `${base} Track API latency [28 ms].`,
      'Increase API throughput and track API latency [28 ms].',
    ],
    [
      `${base} Track API latency - 28 ms.`,
      'Increase API throughput and track API latency - 28 ms.',
    ],
    ...[
      'Spotify',
      'Shopify',
      'Midsize',
      'Oversize',
      'Noise',
      'Cache',
      'Model',
      'Project',
      'Group',
      'Store',
      'Query',
      'List',
      'Alert',
      'Sample',
      'Promise',
      'Surprise',
      'Exercise',
    ].map(
      (n) =>
        [
          `${base} ${n} API latency.`,
          `Increase API throughput and ${n.toLowerCase()} API latency.`,
        ] as const,
    ),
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
  for (const v of ['analyze', 'analyse', 'compute', 'gauge', 'troubleshoot', 'tabulate']) {
    const src = `${base} Track API throughput and ${v} API latency.`;
    const claim = `Increase API throughput and ${v} API latency.`;
    expect(hasDirectionConflict(claim, [src], PrepGroundingLex.topicStemsOf)).toBe(false);
  }
});

test('Round-62 unspaced operators and substantive paren flattening', () => {
  const mixed = ['My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.'];
  for (const op of [
    '=',
    ' =',
    '@=',
    ' @=',
    '**',
    ' **',
    '???=',
    ' ???=',
    ', ???=',
    '>>=',
    '//=',
    '&&=',
    '||=',
    '-=',
    '===',
    '!==',
  ]) {
    expect(hasNumberUnitMismatch(`At Beta${op}my team and I cut latency to 28 ms.`, mixed)).toBe(
      true,
    );
  }
  for (const ok of [
    '**28 ms** at Acme.',
    'https://example.com?a=1&b=2 at Acme cut latency to 28 ms.',
    'Built C++ and C# services at Acme.',
    'Why?? Cut latency to 28 ms at Acme.',
    'Uptime<=99.9% at Acme.',
  ]) {
    expect(hasNumberUnitMismatch(ok, [ok])).toBe(false);
  }

  const zeroAdj = { delta: 0, conflict: false, gaps: [], gapTypes: [], note: '' };
  for (const span of [
    'Jan. 1 at 5:00 p.m. (UTC+05:30)',
    'Jan. 1 at 5:00 p.m. (EST, exactly)',
    'Jan. 1 at 5:00 p.m. (UTC-5, exactly)',
    'Jan. 1, 2026, at 5:00 p.m. (EST), exactly, today, so far',
  ]) {
    const negLat = `I have not, as of ${span}, cut latency to 28 ms.`;
    expect(
      PrepGroundingPolarity.hasPolarityOrDirectionConflict(
        'I cut latency to 28 ms.',
        [negLat],
        PrepGroundingLex.topicStemsOf,
      ),
    ).toBe(true);
    const negPace = `We have not, as of ${span}, offered sustainable pace.`;
    expect(
      TriageScoring.directionAdjustmentsOf(
        { title: 'Eng', posting: negPace },
        { targetStages: [], workPace: 'sustainable' },
      ),
    ).toEqual(zeroAdj);
  }
  for (const sub of [
    '(5 s)',
    '(5 MB)',
    '(1,000 requests)',
    '(sold 10 cars)',
    '(EST, 5 s)',
    '(EST) (5 s)',
  ]) {
    const src = `I have not, as of Jan. 1 at 5:00 p.m. ${sub}, cut latency to 28 ms.`;
    expect(
      PrepGroundingPolarity.hasPolarityOrDirectionConflict(
        'I cut latency to 28 ms.',
        [src],
        PrepGroundingLex.topicStemsOf,
      ),
    ).toBe(false);
    const pace = `We have not, as of Jan. 1 at 5:00 p.m. ${sub}, offered sustainable pace.`;
    expect(
      TriageScoring.directionAdjustmentsOf(
        { title: 'Eng', posting: pace },
        { targetStages: [], workPace: 'sustainable' },
      ).delta,
    ).toBeGreaterThan(0);
  }
});
