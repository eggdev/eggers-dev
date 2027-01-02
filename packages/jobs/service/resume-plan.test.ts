import { expect, test } from 'bun:test';

import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import type { FitPoint } from '@repo/jobs/contract/fit-checks';
import * as Resume from '@repo/jobs/contract/resume';
import * as ResumeAltitude from '@repo/jobs/service/resume-altitude';
import * as ResumePlan2 from '@repo/jobs/service/resume-plan';
import type { PlanBank, ResumePlan } from '@repo/jobs/service/resume-plan';

let tick = 0;
const stamp = () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)).toISOString();
const role = (id: string, start: string, end: string, fields: Partial<Role> = {}): Role => ({
  id,
  employer: id,
  title: 'Software Engineer',
  start,
  end,
  private: false,
  createdAt: stamp(),
  updatedAt: stamp(),
  ...fields,
});
const project = (id: string, roleId: string, fields: Partial<Project> = {}): Project => ({
  id,
  roleId,
  name: id,
  context: '',
  action: '',
  result: '',
  learning: '',
  private: false,
  createdAt: stamp(),
  updatedAt: stamp(),
  ...fields,
});
const fact = (id: string, projectId: string, text: string, fields: Partial<Fact> = {}): Fact => ({
  id,
  projectId,
  text,
  private: false,
  createdAt: stamp(),
  updatedAt: stamp(),
  ...fields,
});
const chip = (projectId: string, key: string, name: string): ProjectTechnology => ({
  id: `${projectId}:${key}`,
  projectId,
  key,
  name,
  status: 'confirmed',
  source: 'owner',
  evidence: '',
  createdAt: stamp(),
  updatedAt: stamp(),
});
const found = (text: string, factIds: string[], kind: FitPoint['kind'] = 'required') =>
  ({ kind, text, status: 'found', factIds }) satisfies FitPoint;

/** Facts with no words in common, so each one is a cluster of its own. */
const distinct = [
  'Shipped the league pass storefront redesign',
  'Moved warehouse scheduling onto a booking calendar',
  'Rebuilt the onboarding wizard for advertisers',
  'Replaced nightly cron reports with streaming dashboards',
  'Introduced feature flags around pricing experiments',
  'Documented incident runbooks for overnight responders',
];
const factsOf = (projectId: string, count: number, prefix = projectId) =>
  distinct.slice(0, count).map((text, at) => fact(`${prefix}-${String(at)}`, projectId, text));

const slotsOf = (plan: ResumePlan, roleId: string) =>
  plan.slots.filter((slot) => slot.roleId === roleId);

/** A career of five jobs and one role the owner keeps off the resume. */
const career: PlanBank = {
  roles: [
    role('lv', '2024-10', ''),
    role('nba', '2022-03', '2024-10'),
    role('ms', '2020-04', '2021-03'),
    role('syn', '2017-03', '2019-11'),
    role('ga', '2016-01', '2016-04', { resumeRole: 'early' }),
    role('swim', '2013-01', '2017-01', { resumeRole: 'omit' }),
  ],
  projects: [
    project('p-lv', 'lv'),
    project('p-nba', 'nba'),
    project('p-ms', 'ms'),
    project('p-syn', 'syn'),
    project('p-ga', 'ga'),
    project('p-swim', 'swim'),
  ],
  facts: [
    ...factsOf('p-lv', 6),
    ...factsOf('p-nba', 5),
    ...factsOf('p-ms', 3),
    ...factsOf('p-syn', 4),
    ...factsOf('p-ga', 2),
    ...factsOf('p-swim', 3),
  ],
  technologies: [],
};

test('every job the resume keeps shows, by its budget, and a role marked omit gives no fact', () => {
  const plan = ResumePlan2.planResume(career, {}, [], '2026-12');
  expect(plan.budgets).toEqual([
    { parent: 'role:lv', min: 4, max: 5, ceiling: 5 },
    // Ended 26 months before the latest role, after 31 months: still primary.
    { parent: 'role:nba', min: 4, max: 5, ceiling: 5 },
    { parent: 'role:ms', min: 1, max: 2, ceiling: 2 },
    { parent: 'role:syn', min: 2, max: 3, ceiling: 3 },
    { parent: 'role:ga', min: 1, max: 1, ceiling: 1 },
  ]);
  expect(['lv', 'nba', 'ms', 'syn', 'ga'].map((id) => slotsOf(plan, id).length)).toEqual([
    4, 4, 1, 2, 1,
  ]);
  const omitted = ResumePlan2.omittedFactIdsOf(career);
  expect(omitted).toEqual(new Set(['p-swim-0', 'p-swim-1', 'p-swim-2']));
  expect(plan.slots.some((slot) => slot.factIds.some((id) => omitted.has(id)))).toBe(false);
  expect(plan.slots.map((slot) => slot.slotId)).toEqual(
    plan.slots.map((_, at) => `S${String(at + 1)}`),
  );
  // The same bank in another order gives the same plan.
  const shuffled = {
    ...career,
    facts: career.facts.toReversed(),
    roles: career.roles.toReversed(),
  };
  expect(ResumePlan2.planResume(shuffled, {}, [], '2026-12')).toEqual(plan);
});

test('the plan preserves tied roles even if the second was created later', () => {
  const roles = ['z', 'a'].map((id) => role(id, '2024-01', ''));
  const bank = {
    roles,
    projects: roles.map(({ id }) => project(id, id)),
    facts: roles.flatMap(({ id }) => factsOf(id, 1)),
    technologies: [],
  };
  const plan = ResumePlan2.planResume(bank, {}, [], '2026-12');
  expect(plan.slots.map((slot) => slot.roleId)).toEqual(['z', 'a']);
});

test('a concurrent role takes 3 to 4, and budgets scale down when their minimums pass the cap', () => {
  const concurrent = ResumePlan2.planResume(
    {
      roles: [role('bar', '2023-08', '', { resumeRole: 'concurrent' })],
      projects: [project('p-bar', 'bar')],
      facts: factsOf('p-bar', 6),
      technologies: [],
    },
    {},
    [],
    '2026-12',
  );
  expect(concurrent.budgets).toEqual([{ parent: 'role:bar', min: 3, max: 4, ceiling: 4 }]);
  const many = globalThis.Array.from({ length: 7 }, (_, at) => `r${String(at)}`);
  const crowded = ResumePlan2.planResume(
    {
      roles: many.map((id, at) =>
        role(id, `20${String(10 + at)}-01`, `20${String(11 + at)}-06`, { resumeRole: 'primary' }),
      ),
      projects: many.map((id) => project(`p-${id}`, id)),
      facts: many.flatMap((id) => factsOf(`p-${id}`, 5)),
      technologies: [],
    },
    {},
    [],
    '2026-12',
  );
  // Seven primary roles want 28 bullets at least: each gets 3, so 21 fit.
  expect(crowded.budgets.every((budget) => budget.min === 3)).toBe(true);
  expect(crowded.slots.length).toBeLessThanOrEqual(Resume.resumeLimits.lines);
  expect(many.every((id) => slotsOf(crowded, id).length >= 3)).toBe(true);
  // Fifteen primary roles reserve one bullet each before any role takes a second anchor.
  const fifteen = globalThis.Array.from({ length: 15 }, (_, at) => `f${String(at)}`);
  const packed = ResumePlan2.planResume(
    {
      roles: fifteen.map((id, at) =>
        role(id, `${String(2010 + at)}-01`, `${String(2011 + at)}-06`, { resumeRole: 'primary' }),
      ),
      projects: fifteen.map((id) => project(`p-${id}`, id)),
      facts: fifteen.flatMap((id) => factsOf(`p-${id}`, 5)),
      technologies: [],
    },
    {},
    [],
    '2026-12',
  );
  expect(packed.slots).toHaveLength(Resume.resumeLimits.lines);
  expect(fifteen.every((id) => slotsOf(packed, id).length >= 1)).toBe(true);
  // Three primary roles + 18 early roles (21 jobs): every job gets at least 1 slot within the 24 cap.
  const earlyIds = globalThis.Array.from({ length: 18 }, (_, at) => `e${String(at)}`);
  const mixed = ResumePlan2.planResume(
    {
      roles: [
        role('p0', '2025-01', '', { resumeRole: 'primary' }),
        role('p1', '2023-01', '2024-12', { resumeRole: 'primary' }),
        role('p2', '2021-01', '2022-12', { resumeRole: 'primary' }),
        ...earlyIds.map((id, at) =>
          role(id, `${String(2002 + at)}-01`, `${String(2002 + at)}-12`, { resumeRole: 'early' }),
        ),
      ],
      projects: ['p0', 'p1', 'p2', ...earlyIds].map((id) => project(`pr-${id}`, id)),
      facts: ['p0', 'p1', 'p2', ...earlyIds].flatMap((id) => factsOf(`pr-${id}`, 5)),
      technologies: [],
    },
    {},
    [],
    '2026-12',
  );
  expect(mixed.slots).toHaveLength(Resume.resumeLimits.lines);
  expect(['p0', 'p1', 'p2', ...earlyIds].every((id) => slotsOf(mixed, id).length >= 1)).toBe(true);
});

/** Three roles that did A/B testing, and a newest role that did not. */
const abBank: PlanBank = {
  roles: [
    role('lv', '2024-10', ''),
    role('nba', '2022-03', '2024-10'),
    role('ms', '2020-04', '2021-03'),
    role('syn', '2017-03', '2019-11'),
  ],
  projects: [
    project('p-lv', 'lv'),
    project('p-nba', 'nba'),
    project('p-ms', 'ms'),
    project('p-syn', 'syn'),
  ],
  facts: [
    ...factsOf('p-lv', 6),
    ...factsOf('p-nba', 3),
    fact('nba-ab', 'p-nba', 'Ran A/B tests on the subscription checkout funnel'),
    fact('ms-ab', 'p-ms', 'Ran 12 A/B experiments on the storage signup page'),
    fact('ms-other', 'p-ms', 'Moved warehouse scheduling onto a booking calendar'),
    fact('ms-k8s', 'p-ms', 'Deployed the pricing service on Kubernetes'),
    fact('syn-ab', 'p-syn', 'Ran A/B tests on magazine renewal offers'),
    ...factsOf('p-syn', 3),
  ],
  technologies: [],
};

test('a rare skill claims its newest eligible role, without stuffing the newest role, and an older role shows a different topic', () => {
  const plan = ResumePlan2.planResume(
    abBank,
    {},
    [found('A/B testing', ['syn-ab', 'ms-ab', 'nba-ab']), found('Kubernetes', ['ms-k8s'])],
    '2026-12',
  );
  const cited = plan.slots.flatMap((slot) => slot.factIds);
  // NBA is the newest role with A/B testing; MakeSpace and Synapse keep their slots for other work.
  expect(cited).toContain('nba-ab');
  expect(cited).not.toContain('ms-ab');
  expect(cited).not.toContain('syn-ab');
  expect(plan.slots.find((slot) => slot.factIds.includes('nba-ab'))?.coveredPointTexts).toEqual([
    'A/B testing',
  ]);
  // A skill only MakeSpace holds is that role's point slot, and the newest role stays in its budget.
  expect(plan.slots.find((slot) => slot.factIds.includes('ms-k8s'))?.reason).toBe('point');
  expect(slotsOf(plan, 'lv').length).toBeLessThanOrEqual(5);
  expect(slotsOf(plan, 'lv').some((slot) => slot.coveredPointTexts.length > 0)).toBe(false);
  // MakeSpace's second slot skips its A/B work, a topic NBA covers, though that fact holds a number.
  expect(
    ResumeAltitude.altitudeOf(abBank.facts.find((each) => each.id === 'ms-ab') as Fact),
  ).toBeGreaterThan(
    ResumeAltitude.altitudeOf(abBank.facts.find((each) => each.id === 'ms-other') as Fact),
  );
  const backfilled = ResumePlan2.planResume(
    abBank,
    {},
    [found('A/B testing', ['nba-ab'])],
    '2026-12',
  );
  expect(slotsOf(backfilled, 'ms').flatMap((slot) => slot.factIds)).not.toContain('ms-ab');
});

test('flagship work survives keyword matching: each recent primary role reserves its top clusters', () => {
  const keywords = factsOf('p-lv', 6).map((each) => ({ ...each, tier: 'ops' as const }));
  const bank: PlanBank = {
    roles: [role('lv', '2024-10', '')],
    projects: [project('p-lv', 'lv'), project('p-up', 'lv', { reach: '2,000 lenders' })],
    facts: [
      ...keywords,
      fact('anchor', 'p-lv', 'Grew lending revenue to $10K per month', { tier: 'impact' }),
      fact('reach', 'p-up', 'Owned the credit decision engine'),
    ],
    technologies: [],
  };
  const plan = ResumePlan2.planResume(
    bank,
    {},
    keywords.map((each) => found(each.text, [each.id])),
    '2026-12',
  );
  const cited = plan.slots.flatMap((slot) => slot.factIds);
  expect(cited).toContain('anchor');
  expect(cited).toContain('reach');
  expect(
    plan.slots.filter((slot) => slot.reason === 'anchor').flatMap((slot) => slot.factIds),
  ).toEqual(['anchor', 'reach']);
  expect(plan.slots).toHaveLength(5);
});

test('every slot holds 1 to 3 facts of one project, a daily measure stays alone, and a side project answers only what no job can', () => {
  const related = [
    'Built the payments queue retry worker',
    'Cut payments queue retries by half with backoff',
    'Added payments queue alerts for stuck retries',
    'Moved the payments queue onto managed retries',
    'Wrote the payments queue retry runbook',
  ];
  const bank: PlanBank = {
    roles: [
      role('job', '2021-01', '', { resumeRole: 'primary' }),
      role('app', '2023-01', '', { kind: 'side' }),
    ],
    projects: [project('p-job', 'job'), project('p-app', 'app'), project('p-talk', '')],
    facts: [
      ...related.map((text, at) => fact(`q${String(at)}`, 'p-job', text)),
      fact('stats', 'p-job', 'Ran 2,000 payments queue retry agent runs', {
        source: 'agent-stats',
      }),
      fact('app-1', 'p-app', 'Published a basketball stats app with 900 users'),
      fact('app-2', 'p-app', 'Wrote a scraper for box scores'),
      fact('talk', 'p-talk', 'Gave a talk on payments queues'),
    ],
    technologies: [chip('p-job', 'go', 'Go')],
  };
  const clusters = ResumeAltitude.clustersOf(
    bank.projects[0] as Project,
    bank.facts.filter((each) => each.projectId === 'p-job'),
    bank.technologies,
  );
  expect(clusters.every((cluster) => cluster.facts.length >= 1 && cluster.facts.length <= 3)).toBe(
    true,
  );
  expect(clusters.find((cluster) => cluster.isDailyMeasure)?.facts.map((each) => each.id)).toEqual([
    'stats',
  ]);
  const plan = ResumePlan2.planResume(
    bank,
    {},
    [
      found('Retry workers', ['q0']),
      found('Sports data', ['app-1']),
      found('Queues', ['q1', 'talk']),
    ],
    '2026-12',
  );
  const projectOf = new Map(bank.facts.map((each) => [each.id, each.projectId]));
  for (const slot of plan.slots) {
    expect(slot.factIds.length).toBeGreaterThanOrEqual(1);
    expect(slot.factIds.length).toBeLessThanOrEqual(3);
    expect(slot.factIds.every((id) => projectOf.get(id) === slot.projectId)).toBe(true);
    expect(slot.isDailyMeasure).toBe(slot.factIds.includes('stats'));
    expect(slot.facts).toEqual(
      slot.factIds.map((id) => bank.facts.find((each) => each.id === id)?.text ?? ''),
    );
  }
  expect(plan.slots.find((slot) => slot.projectId === 'p-job')?.technologies).toEqual(['Go']);
  // Only the job knows queues, so the talk outside any role stays off; the app answers sports data.
  expect(plan.slots.filter((slot) => slot.roleId === 'app').map((slot) => slot.factIds[0])).toEqual(
    ['app-1'],
  );
  expect(plan.slots.some((slot) => slot.projectId === 'p-talk')).toBe(false);
  // With no job at all, side work fills the resume.
  const sideOnly = ResumePlan2.planResume(
    { ...bank, roles: [bank.roles[1] as Role] },
    {},
    [],
    '2026-12',
  );
  expect(sideOnly.slots.map((slot) => slot.projectId)).toEqual(['p-app', 'p-talk']);
});

test('altitude reads the tier first, then the bank: scale lifts a fact, commit-log trivia sinks it', () => {
  const p = project('p', 'r');
  const trivia = fact(
    't',
    'p',
    '88.6% reduction in local warm benchmark from 3.304 ms to 0.376 ms',
  );
  const scale = fact('s', 'p', 'Launched the subscription checkout used by 100K+ subscribers');
  expect(ResumeAltitude.altitudeOf(scale, p)).toBeGreaterThan(ResumeAltitude.altitudeOf(trivia, p));
  expect(ResumeAltitude.altitudeOf({ ...trivia, tier: 'architecture' }, p)).toBeGreaterThan(
    ResumeAltitude.altitudeOf(scale, p),
  );
  expect(
    ResumeAltitude.altitudeOf(
      fact('x', 'p', 'Owned billing'),
      project('q', 'r', { reach: '1M users' }),
    ),
  ).toBeGreaterThan(ResumeAltitude.altitudeOf(fact('y', 'p', 'Owned billing'), p));
  expect(ResumeAltitude.altitudeOf(fact('seats', 'p', 'Supported 116 seats'), p)).toBeGreaterThan(
    ResumeAltitude.altitudeOf(fact('line', 'p', 'Changed line 116'), p),
  );
  expect(ResumeAltitude.altitudeOf(fact('cov', 'p', 'Coverage about 40%'), p)).toBeGreaterThan(
    ResumeAltitude.altitudeOf(fact('line', 'p', 'Changed line 116'), p),
  );
});
