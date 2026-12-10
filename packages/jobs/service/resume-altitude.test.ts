import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { altitudeOf, clustersOf, sameRolePenalty } from '@repo/jobs/service/resume-altitude';
import { jobBudget } from '@repo/jobs/service/resume-budget';
import { planResume } from '@repo/jobs/service/resume-plan';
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

test('micro-benchmark percentages, decimal ms regressions, and raw test counts never outrank product facts', () => {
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

  expect(altitudeOf(warmBench, p)).toBeLessThan(10);
  expect(altitudeOf(msReg, p)).toBeLessThan(10);
  expect(altitudeOf(testCount, p)).toBeLessThan(10);
  expect(altitudeOf(product, p)).toBeGreaterThan(altitudeOf(warmBench, p));
  expect(altitudeOf(product, p)).toBeGreaterThan(altitudeOf(msReg, p));
  expect(altitudeOf(product, p)).toBeGreaterThan(altitudeOf(testCount, p));
});

const firstCluster = (target: Project, facts: ReadonlyArray<Fact>) => {
  const [cluster] = clustersOf(target, facts, []);
  if (!cluster) {
    throw new Error('Expected at least one cluster');
  }
  return cluster;
};

test('camelCase ScoreStrip and spaced Score Strip merge into one cluster and same-role repeats pay a penalty', () => {
  const p = project('p-strip', 'r1');
  const f1 = fact('f1', 'p-strip', 'Owned React UI for NBA.com Score Strip across live games.');
  const f2 = fact('f2', 'p-strip', 'Built a site-wide ScoreStrip fed by the Core API feed.');
  const clusters = clustersOf(p, [f1, f2], []);
  expect(clusters).toHaveLength(1);
  expect(clusters[0]?.facts.map((item) => item.id)).toEqual(['f1', 'f2']);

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
  expect(sameRolePenalty(sameProject, [c1])).toBeGreaterThan(0);
  expect(sameRolePenalty(checkoutB, [checkoutA])).toBeGreaterThan(0);
  expect(sameRolePenalty(unrelated, [c1])).toBe(0);
});

test('unmarked roles that ended over eight years ago decay to one bullet while newer ones keep up to three', () => {
  // 2026-12 as integer month index: 2017-04 is 116 months earlier, 2019-12 is 84 months earlier.
  const latestEnd = 2026 * 12 + 11;
  const oldRole = role('r-old', '2013-08', '2017-04');
  const midRole = role('r-mid', '2017-03', '2019-12');
  expect(jobBudget(oldRole, latestEnd, latestEnd)).toEqual({ min: 1, max: 1, tier1: false });
  expect(jobBudget(midRole, latestEnd, latestEnd)).toEqual({ min: 2, max: 3, tier1: false });

  // End-to-end plan confirms old unmarked role stays at 1 bullet even with multiple strong facts.
  const bank: PlanBank = {
    roles: [role('r-now', '2024-01', ''), oldRole],
    projects: [project('p-now', 'r-now'), project('p-old', 'r-old')],
    facts: [
      fact('f-now', 'p-now', 'Led platform architecture for 500K users.'),
      fact('f-old-1', 'p-old', 'Managed 150 swimmers across regional championships.'),
      fact('f-old-2', 'p-old', 'Coordinated 20 coaches for seasonal training schedules.'),
    ],
    technologies: [],
  };
  const plan = planResume(bank, {}, [], '2026-12');
  expect(plan.slots.filter((slot) => slot.roleId === 'r-old')).toHaveLength(1);
});
