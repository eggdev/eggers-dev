import { expect, test } from 'bun:test';

import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import { hasDirectionConflict } from '@repo/jobs/contract/prep-grounding-dir';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingPolarity from '@repo/jobs/contract/prep-grounding-polarity';
import { hasNumberUnitMismatch } from '@repo/jobs/contract/prep-grounding-units';
import * as TriageScoring from '@repo/jobs/service/triage-scoring';

const naiveTokenize = (text: string): ReadonlyArray<string> =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

test('Round-61 bare NP / metric-label veto and morphology neutral verbs', () => {
  const rejectPairs: ReadonlyArray<readonly [string, string]> = [
    [
      'Reduce API latency and increase API throughput. Backend API latency — 28 ms.',
      'Increase API throughput and backend API latency.',
    ],
    [
      'Reduce API latency and increase API throughput. Private API latency.',
      'Increase API throughput and private API latency.',
    ],
    [
      'Reduce API latency and increase API throughput. Track API latency — 28 ms.',
      'Increase API throughput and track API latency.',
    ],
    [
      'Reduce API latency and increase API throughput. Track API latency (28 ms).',
      'Increase API throughput and track API latency.',
    ],
    [
      'Reduce API latency and increase API throughput. Enterprise API latency.',
      'Increase API throughput and enterprise API latency.',
    ],
    [
      'Reduce API latency and increase API throughput. Size API latency.',
      'Increase API throughput and size API latency.',
    ],
  ];
  for (const [source, bad] of rejectPairs) {
    expect(hasDirectionConflict(bad, [source], PrepGroundingLex.topicStemsOf)).toBe(true);
    expect(
      InterviewPrepGrounding.isGroundedRoleProblem({
        problem: 'Build reliable APIs.',
        evidence: bad,
        postingSources: ['Build reliable APIs.', source],
        avoidTerms: [],
      }),
    ).toBe(false);
  }

  const allowPairs: ReadonlyArray<readonly [string, string]> = [
    [
      'Reduce API latency and increase API throughput. Track API throughput and visualize API latency.',
      'Increase API throughput and visualize API latency.',
    ],
    [
      'Reduce API latency and increase API throughput. Track API throughput and quantify API latency.',
      'Increase API throughput and quantify API latency.',
    ],
    [
      'Reduce API latency and increase API throughput. Track API throughput and summarize API latency.',
      'Increase API throughput and summarize API latency.',
    ],
  ];
  for (const [source, ok] of allowPairs) {
    expect(hasDirectionConflict(ok, [source], PrepGroundingLex.topicStemsOf)).toBe(false);
    expect(
      InterviewPrepGrounding.isGroundedRoleProblem({
        problem: 'Build reliable APIs.',
        evidence: ok,
        postingSources: ['Build reliable APIs.', source],
        avoidTerms: [],
      }),
    ).toBe(true);
  }
});

test('Round-61 clause-bounded universal adverbial exclusions', () => {
  for (const kept of [
    'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone on any type of medical leave.',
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
  for (const excl of [
    'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any time under any circumstances.',
    'I used to prefer public companies, but I avoid all companies with no exceptions to the rule at any time.',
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
});

test('Round-61 parenthesized time zones inside comma chains', () => {
  const zeroAdj = { delta: 0, conflict: false, gaps: [], gapTypes: [], note: '' };
  for (const span of [
    'Jan. 1 at 5:00 p.m. (EST)',
    'Jan. 1 at 5:00 p.m. (EST) (exactly)',
    'Jan. 1 at 5:00 p.m. (UTC-5)',
  ]) {
    const negLatency = `I have not, as of ${span}, cut latency to 28 ms.`;
    expect(
      PrepGroundingPolarity.hasPolarityOrDirectionConflict(
        'I cut latency to 28 ms.',
        [negLatency],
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
    expect(
      TriageScoring.directionAdjustmentsOf(
        { title: 'Eng', posting: negPace },
        { targetStages: [], workPace: 'intense' },
      ),
    ).toEqual(zeroAdj);
  }
  for (const bad of [
    'I have not, as of Jan. 1, (5 ms), cut latency to 28 ms.',
    'I have not, as of Jan. 1 at 5:00 p.m. (cut latency), cut latency to 28 ms.',
  ]) {
    expect(
      PrepGroundingPolarity.hasPolarityOrDirectionConflict(
        'I cut latency to 28 ms.',
        [bad],
        PrepGroundingLex.topicStemsOf,
      ),
    ).toBe(false);
  }
});

test('Round-61 symbolic comparison relations and unspaced compound operators', () => {
  const relReject: ReadonlyArray<readonly [string, string]> = [
    ['Latency ≤ 28 ms at Acme.', 'Latency ≥ 28 ms at Acme.'],
    ['Latency <= 28 ms at Acme.', 'Latency >= 28 ms at Acme.'],
    ['Latency < 28 ms at Acme.', 'Latency > 28 ms at Acme.'],
    ['Latency = 28 ms at Acme.', 'Latency != 28 ms at Acme.'],
    ['Latency ≠ 28 ms at Acme.', 'Latency 28 ms at Acme.'],
    ['Margin ≤ -12% at Acme.', 'Margin ≥ -12% at Acme.'],
    ['Latency at most 28 ms at Acme.', 'Latency under 28 ms at Acme.'],
  ];
  for (const [src, cand] of relReject) {
    expect(hasNumberUnitMismatch(cand, [src])).toBe(true);
  }

  const relAllow: ReadonlyArray<readonly [string, string]> = [
    ['Latency <= 28 ms at Acme.', 'Latency at most 28 ms at Acme.'],
    ['Latency ≤ 28 ms at Acme.', 'Latency at most 28 ms at Acme.'],
    ['Latency < 28 ms at Acme.', 'Latency under 28 ms at Acme.'],
    ['Latency == 28 ms at Acme.', 'Latency = 28 ms at Acme.'],
    ['Latency ~ 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'],
    ['Latency no more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'],
    ['Cut errors by 12% at Acme.', 'Cut errors by 12% at Acme.'],
    ['Why?? Cut latency to 28 ms at Acme.', 'Why?? Cut latency to 28 ms at Acme.'],
    ['Uptime<=99.9% at Acme.', 'Uptime<=99.9% at Acme.'],
    [
      'https://example.com?a=1&b=2 at Acme cut latency to 28 ms.',
      'https://example.com?a=1&b=2 at Acme cut latency to 28 ms.',
    ],
  ];
  for (const [src, cand] of relAllow) {
    expect(hasNumberUnitMismatch(cand, [src])).toBe(false);
  }

  const mixed = ['My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.'];
  for (const op of ['%=', '?=', '??=', '<<=', '**=', '<>', '<=>']) {
    expect(hasNumberUnitMismatch(`At Beta${op}my team and I cut latency to 28 ms.`, mixed)).toBe(
      true,
    );
  }
});
