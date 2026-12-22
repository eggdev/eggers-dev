import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import * as ResumeAltitude from '@repo/jobs/service/resume-altitude';
import * as ResumeBudget from '@repo/jobs/service/resume-budget';
import * as ResumePlan from '@repo/jobs/service/resume-plan';
import type { PlanBank } from '@repo/jobs/service/resume-plan';

const at = '2026-12-09T12:00:00.000Z';

const role = (id: string, start: string, end = '', extra: Partial<Role> = {}): Role => ({
  id,
  employer: id,
  title: 'Engineer',
  start,
  end,
  website: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const project = (id: string, roleId: string, extra: Partial<Project> = {}): Project => ({
  id,
  roleId,
  name: id,
  context: '',
  action: '',
  result: '',
  learning: '',
  active: false,
  private: false,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

const fact = (id: string, projectId: string, text: string, extra: Partial<Fact> = {}): Fact => ({
  id,
  projectId,
  text,
  source: 'owner',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

test('micro-benchmark percentages, decimal ms regressions, and raw test counts never outrank product facts, while production latency keeps scale', () => {
  const p = project('p', 'r');
  const warmBench = fact(
    'bench',
    'p',
    'Reduced PostgreSQL dashboard-query time in a local warm benchmark from 3.304 ms to 0.376 ms, an 88.6% reduction.',
  );
  const msReg = fact(
    'reg',
    'p',
    'Recorded a local PostgreSQL regression from 5.638 ms to 6.596 ms at the median, a 17.0% increase.',
  );
  const testCount = fact('tests', 'p', 'Wrote 99 pytest tests covering sync and SQL migrations.');
  const product = fact('prod', 'p', 'Built production LLM workflows for receipt classification.');
  const prodLatencyMs = fact(
    'lat-ms',
    'p',
    'Reduced p95 latency from 800 ms to 120 ms for 1M daily users.',
  );
  const prodLatencyDec = fact(
    'lat-dec',
    'p',
    'Reduced p95 latency from 800.0 ms to 120.0 ms for 1M daily users.',
  );
  const prodLatencyWords = fact(
    'lat-words',
    'p',
    'Reduced p95 latency from 800 milliseconds to 120 milliseconds for 1M daily users.',
  );

  const prodLatencyEdge = fact(
    'lat-edge',
    'p',
    'Reduced p95 latency from 800 ms to 120 ms for 1M daily users by caching responses at local edge servers.',
  );

  expect(ResumeAltitude.altitudeOf(warmBench, p)).toBeLessThan(10);
  expect(ResumeAltitude.altitudeOf(msReg, p)).toBeLessThan(10);
  expect(ResumeAltitude.altitudeOf(testCount, p)).toBeLessThan(10);
  expect(ResumeAltitude.altitudeOf(product, p)).toBeGreaterThan(
    ResumeAltitude.altitudeOf(warmBench, p),
  );
  expect(ResumeAltitude.altitudeOf(product, p)).toBeGreaterThan(
    ResumeAltitude.altitudeOf(msReg, p),
  );
  expect(ResumeAltitude.altitudeOf(product, p)).toBeGreaterThan(
    ResumeAltitude.altitudeOf(testCount, p),
  );
  expect(ResumeAltitude.altitudeOf(prodLatencyMs, p)).toBe(
    ResumeAltitude.altitudeOf(prodLatencyWords, p),
  );
  expect(ResumeAltitude.altitudeOf(prodLatencyDec, p)).toBe(
    ResumeAltitude.altitudeOf(prodLatencyWords, p),
  );
  expect(ResumeAltitude.altitudeOf(prodLatencyEdge, p)).toBe(
    ResumeAltitude.altitudeOf(prodLatencyWords, p),
  );
  expect(ResumeAltitude.altitudeOf(prodLatencyDec, p)).toBeGreaterThan(
    ResumeAltitude.altitudeOf(product, p),
  );
});

const firstCluster = (target: Project, facts: ReadonlyArray<Fact>) => {
  const [cluster] = ResumeAltitude.clustersOf(target, facts, []);
  if (!cluster) {
    throw new Error('Expected at least one cluster');
  }
  return cluster;
};

test('camelCase ScoreStrip merges with Score Strip, catalog technologies stay one token, and same-role repeats pay a penalty', () => {
  const p = project('p-strip', 'r1');
  const f1 = fact('f1', 'p-strip', 'Owned React UI for NBA.com Score Strip across live games.');
  const f2 = fact('f2', 'p-strip', 'Built a site-wide ScoreStrip fed by the Core API feed.');
  const clusters = ResumeAltitude.clustersOf(p, [f1, f2], []);
  expect(clusters).toHaveLength(1);
  expect(clusters[0]?.facts.map((item) => item.id)).toEqual(['f1', 'f2']);

  // Single compound technology names (TypeScript, TypeScript-based, OpenSearch, PostgreSQL) count as one shared word.
  for (const pair of [
    ['Tuned TypeScript geospatial queries.', 'Authored TypeScript onboarding tutorials.'],
    [
      'Tuned TypeScript-based geospatial queries.',
      'Authored TypeScript-based onboarding tutorials.',
    ],
    ['Tuned OpenSearch geospatial queries.', 'Authored OpenSearch onboarding tutorials.'],
    ['Tuned PostgreSQL geospatial indexes.', 'Authored PostgreSQL onboarding tutorials.'],
  ] as const) {
    expect(
      ResumeAltitude.clustersOf(
        p,
        [fact('a', 'p-strip', pair[0]), fact('b', 'p-strip', pair[1])],
        [],
      ),
    ).toHaveLength(2);
  }

  // Distinct clusters from the same project or overlapping domain topic pay sameRolePenalty.
  const other = project('p-other', 'r1');
  const c1 = firstCluster(p, [f1]);
  const sameProject = firstCluster(p, [
    fact('f3', 'p-strip', 'Rendered live Score Strip states on game pages.'),
  ]);
  const checkoutA = firstCluster(p, [
    fact('f-pay-a', 'p-strip', 'Built League Pass checkout flows for 100K+ subscriptions.'),
  ]);
  const checkoutB = firstCluster(other, [
    fact('f-pay-b', 'p-other', 'Migrated checkout billing onto a shared payment schema.'),
  ]);
  const unrelated = firstCluster(other, [
    fact('f4', 'p-other', 'Published a site-wide accessibility audit across landing pages.'),
  ]);
  expect(ResumeAltitude.sameRolePenalty(sameProject, [c1])).toBeGreaterThan(0);
  expect(ResumeAltitude.sameRolePenalty(checkoutB, [checkoutA])).toBeGreaterThan(0);
  expect(ResumeAltitude.sameRolePenalty(unrelated, [c1])).toBe(0);
});

test('unmarked roles over eight years old or with zero tech decay to one bullet, and future end dates clamp to now', () => {
  // 2026-12 as integer month index: 2017-04 is 116 months earlier, 2019-12 is 84 months earlier.
  const latestEnd = 2026 * 12 + 11;
  const oldRole = role('r-old', '2013-08', '2017-04');
  const midRole = role('r-mid', '2017-03', '2019-12');
  expect(ResumeBudget.jobBudget(oldRole, latestEnd, latestEnd)).toEqual({
    min: 1,
    max: 1,
    tier1: false,
  });
  expect(ResumeBudget.jobBudget(midRole, latestEnd, latestEnd)).toEqual({
    min: 2,
    max: 3,
    tier1: false,
  });
  expect(
    ResumeBudget.jobBudget(role('r-coach', '2024-01', ''), latestEnd, latestEnd, false),
  ).toEqual({
    min: 1,
    max: 1,
    tier1: false,
  });

  // End-to-end plan confirms old role and zero-tech role cap at 1, and a future end never demotes a current job.
  const bank: PlanBank = {
    roles: [
      role('r-now', '2024-01', ''),
      role('r-future', '2025-01', '2040-12'),
      role('r-coach', '2023-01', ''),
      oldRole,
    ],
    projects: [
      project('p-now', 'r-now'),
      project('p-now-tech', 'r-now'),
      project('p-future', 'r-future'),
      project('p-coach', 'r-coach'),
      project('p-old', 'r-old'),
    ],
    facts: [
      fact('f-now-1', 'p-now', 'Led platform architecture for 500K users.'),
      fact('f-now-2', 'p-now', 'Built streaming ingestion pipeline across regions.'),
      fact('f-now-3', 'p-now', 'Designed zero-downtime schema rollout checks.'),
      fact('f-now-4', 'p-now', 'Owned incident response playbooks for payments.'),
      fact('f-fut-1', 'p-future', 'Shipped contract deliverables for cloud rollout.'),
      fact('f-coach-1', 'p-coach', 'Coached 150 swimmers across regional championships.'),
      fact('f-coach-2', 'p-coach', 'Scheduled seasonal swim meets for 20 lanes.'),
      fact('f-old-1', 'p-old', 'Managed 150 swimmers across regional championships.'),
      fact('f-old-2', 'p-old', 'Coordinated 20 coaches for seasonal training schedules.'),
    ],
    technologies: [
      {
        // Tech on a fact-less sibling project of r-now still counts as tech coverage for r-now.
        id: 'p-now-tech:typescript',
        projectId: 'p-now-tech',
        key: 'typescript',
        name: 'TypeScript',
        status: 'confirmed',
        source: 'owner',
        evidence: '',
        createdAt: at,
        updatedAt: at,
      },
    ],
  };
  const plan = ResumePlan.planResume(bank, {}, [], '2026-12');
  expect(plan.slots.filter((slot) => slot.roleId === 'r-now')).toHaveLength(4);
  expect(plan.slots.filter((slot) => slot.roleId === 'r-coach')).toHaveLength(1);
  expect(plan.slots.filter((slot) => slot.roleId === 'r-old')).toHaveLength(1);
});

test('directed, primary technical owner, and millions MAU/DAU receive leadership and scale lift', () => {
  const p = project('p-scale', 'r');
  const plain = fact('plain', 'p-scale', 'Maintained account services for internal tools.');
  const directed = fact('dir', 'p-scale', 'Directed 3 contractors on platform migrations.');
  const owner = fact(
    'own',
    'p-scale',
    'Served as primary technical owner for partner account linking.',
  );
  const mau = fact('mau', 'p-scale', 'Supported account flows used by millions MAU.');
  const dau = fact('dau', 'p-scale', 'Supported live scoreboards used by millions DAU.');

  expect(ResumeAltitude.altitudeOf(directed, p)).toBeGreaterThan(
    ResumeAltitude.altitudeOf(plain, p),
  );
  expect(ResumeAltitude.altitudeOf(owner, p)).toBeGreaterThan(ResumeAltitude.altitudeOf(plain, p));
  expect(ResumeAltitude.altitudeOf(mau, p)).toBeGreaterThan(
    ResumeAltitude.altitudeOf(plain, p) + 4,
  );
  expect(ResumeAltitude.altitudeOf(dau, p)).toBe(ResumeAltitude.altitudeOf(mau, p));
});

test('quantified revenue/profit impact facts outrank non-revenue three-fact impact clusters', () => {
  const revProject = project('p-rev', 'r');
  const infraProject = project('p-infra', 'r');
  const revenue = fact(
    'rev',
    'p-rev',
    'Launched credit platform generating $10K/mo recurring profit with 90% adoption across 2,000+ beds.',
    { tier: 'impact' },
  );
  const infraFacts = [
    fact('i1', 'p-infra', 'Built ingestion gateway endpoints for 2,000+ properties.', {
      tier: 'impact',
    }),
    fact('i2', 'p-infra', 'Scaled ingestion gateway workers for 2,000+ properties.', {
      tier: 'impact',
    }),
    fact('i3', 'p-infra', 'Monitored ingestion gateway retries for 2,000+ properties.', {
      tier: 'impact',
    }),
  ];
  const revCluster = firstCluster(revProject, [revenue]);
  const infraCluster = firstCluster(infraProject, infraFacts);
  expect(infraCluster.facts).toHaveLength(3);
  expect(revCluster.altitude).toBeGreaterThan(infraCluster.altitude);
});
