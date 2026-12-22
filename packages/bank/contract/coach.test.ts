import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import * as Coach from '@repo/bank/contract/coach';
import type { WordingSuggestion } from '@repo/bank/contract/suggestions';

const at = '2026-12-01T12:00:00.000Z';

const project = (fields: Partial<Project>): Project => ({
  id: 'p1',
  roleId: '',
  name: 'Build cache',
  context: '',
  action: '',
  result: '',
  learning: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

const fact = (id: string, text: string): Fact => ({
  id,
  projectId: 'p1',
  text,
  private: false,
  createdAt: at,
  updatedAt: at,
});

const keys = (checks: ReadonlyArray<{ key: string }>) => checks.map((check) => check.key);

test('a strong project has nothing to fix', () => {
  const strong = project({
    context: 'Tests took 40 minutes, so engineers waited on CI.',
    action: 'I moved the test runner to a shared remote cache.',
    result: 'The wait fell from 40 minutes to 6.',
    learning: 'I learned to measure before I optimize, and now I profile first.',
    teamSize: '5 engineers',
  });
  expect(Coach.projectChecks(strong, [fact('f1', 'Cut the wait from 40 minutes to 6.')])).toEqual(
    [],
  );
});

test('each weak part gets its check, with a plain fix', () => {
  const weak = project({
    action: 'We worked on the test runner.',
    result: 'Tests got faster.',
    learning: 'Caching matters.',
  });
  const checks = Coach.projectChecks(weak, [
    fact('f1', 'Helped the team ship it.'),
    fact('f2', 'Wrote the guide.'),
  ]);
  expect(keys(checks)).toEqual([
    'result-measure',
    'action-we',
    'vague-verb:action',
    'learning-personal',
    'scope',
    'vague-verb:fact:f1',
  ]);
  expect(checks[0]?.fix).toContain('as measured by');
  expect(checks.at(-1)?.problem).toBe('Fact 1 says "helped"');
});

test('an empty project asks for a measured Result, a personal Learning and the scope', () => {
  expect(keys(Coach.projectChecks(project({}), []))).toEqual([
    'result-measure',
    'learning-personal',
    'scope',
  ]);
});

test('the plain checks read words', () => {
  expect(Coach.hasMeasure('Doubled the signups.')).toBe(true);
  expect(Coach.hasMeasure('Cut it by 40%.')).toBe(true);
  expect(Coach.hasMeasure('Made it faster.')).toBe(false);
  expect(Coach.hidesTheOwner('We shipped it.')).toBe(true);
  expect(Coach.hidesTheOwner('We shipped it, and I wrote the tests.')).toBe(false);
  expect(Coach.isPersonalChange('I now write the test first.')).toBe(true);
  expect(Coach.isPersonalChange('Tests matter.')).toBe(false);
  expect(Coach.vaguePhraseOf('I was Responsible for  the queue.')).toBe('responsible for');
  expect(Coach.vaguePhraseOf('Built the queue.')).toBeUndefined();
});

test('a role with no standard title asks for one', () => {
  const role: Role = {
    id: 'r1',
    employer: 'Brambleworks',
    title: 'Member of Technical Staff',
    start: '',
    end: '',
    private: false,
    createdAt: at,
    updatedAt: at,
  };
  expect(keys(Coach.roleChecks(role))).toEqual(['standard-title']);
  expect(Coach.roleChecks({ ...role, standardTitle: 'Senior Software Engineer' })).toEqual([]);
});

test("a side role asks for no standard title: its title is the owner's part", () => {
  const side: Role = {
    id: 'r-side',
    kind: 'side',
    employer: 'Basketball',
    title: 'Creator',
    start: '2024-03',
    end: '',
    private: false,
    createdAt: at,
    updatedAt: at,
  };
  expect(Coach.roleChecks(side)).toEqual([]);
  expect(keys(Coach.roleChecks({ ...side, kind: 'job' }))).toEqual(['standard-title']);
});

test('a suggestion shows only while the text is the one the owner asked about', () => {
  const suggestion: WordingSuggestion = {
    id: 'result:p1',
    projectId: 'p1',
    recordId: 'p1',
    part: 'result',
    state: 'ready',
    problem: '',
    original: 'Tests got faster.',
    text: 'Made tests faster.',
    updatedAt: at,
  };
  expect(Coach.currentSuggestion(suggestion, 'Tests got faster.')).toBe(suggestion);
  expect(Coach.currentSuggestion(suggestion, 'Tests got much faster.')).toBeUndefined();
  expect(
    Coach.currentSuggestion({ ...suggestion, state: 'writing' }, 'Other text.'),
  ).toBeUndefined();
  expect(Coach.currentSuggestion(undefined, '')).toBeUndefined();
});

test('defensive phrasing and AI seat-admin framing are flagged without touching neutral wording', () => {
  expect(Coach.defensivePhraseOf('Built a technically challenging MVP for briefings.')).toBe(
    'technically challenging mvp',
  );
  expect(
    Coach.defensivePhraseOf('Built an M365 AI workflow prototype for briefings.'),
  ).toBeUndefined();
  expect(Coach.adminFramingOf('Administered Claude Teams for 50+ staff.')).toBe('administered');
  expect(Coach.adminFramingOf('Administered payroll schedules for 50+ staff.')).toBeUndefined();
  expect(
    Coach.adminFramingOf(
      'Rolled out Claude Teams to 50+ staff with access policies and governance.',
    ),
  ).toBeUndefined();

  const proj = project({
    context: 'Built a technically challenging MVP for daily briefings.',
    action: 'I administered LLM workspaces for 50 staff.',
    result: 'Adopted by 50 staff.',
    learning: 'I now document guardrails before rollout.',
    teamSize: '3 engineers',
  });
  expect(
    keys(
      Coach.projectChecks(proj, [
        fact('f1', 'Just a prototype for internal teams.'),
        fact('f2', 'Provisioned seats for AI assistants across 4 teams.'),
      ]),
    ),
  ).toEqual([
    'defensive-phrasing:context',
    'admin-framing:action',
    'defensive-phrasing:fact:f1',
    'admin-framing:fact:f2',
  ]);
});

const overlapJobFixture = (
  id: string,
  employer: string,
  start: string,
  end: string,
  extra: Partial<Role> = {},
): Role => ({
  id,
  employer,
  title: 'Senior Software Engineer',
  standardTitle: 'Senior Software Engineer',
  start,
  end,
  private: false,
  createdAt: at,
  updatedAt: at,
  ...extra,
});

test('distinct overlapping job dates flag until scoped, while promotions, adjacent months, and side roles pass', () => {
  const base = overlapJobFixture('r1', 'Acme', '2022-03', '2024-10');
  const overlapJob = overlapJobFixture('r2', 'Beta', '2021-09', '2022-05');
  const adjacentJob = overlapJobFixture('r3', 'Gamma', '2021-03', '2022-03');
  const sameEmployer = overlapJobFixture('r4', 'Acme', '2021-09', '2022-05');
  const sideRole = overlapJobFixture('r5', 'Nimbus', '2023-01', '', { kind: 'side' });

  expect(
    Coach.overlappingRolesOf(base, [base, overlapJob, adjacentJob, sameEmployer, sideRole]).map(
      (r) => r.id,
    ),
  ).toEqual(['r2']);
  expect(keys(Coach.roleChecks(base, [base, overlapJob]))).toEqual(['date-overlap']);
  expect(Coach.roleChecks(base, [base, overlapJob])[0]?.problem).toBe('Dates overlap with Beta');

  const third = overlapJobFixture('r6', 'Delta', '2023-01', '2023-06');
  const fourth = overlapJobFixture('r7', 'Epsilon', '2023-02', '2023-07');
  expect(Coach.roleChecks(base, [base, overlapJob, third, fourth])[0]?.problem).toBe(
    'Dates overlap with Beta, Delta and 1 more',
  );

  expect(Coach.roleChecks(base, [base, { ...overlapJob, resumeRole: 'concurrent' }])).toEqual([]);
  expect(Coach.roleChecks(base, [base, { ...overlapJob, resumeRole: 'omit' }])).toEqual([]);
  expect(
    Coach.roleChecks(base, [base, { ...overlapJob, title: 'Contract Frontend Engineer' }]),
  ).toEqual([]);
  expect(
    Coach.roleChecks(base, [base, { ...overlapJob, standardTitle: 'Consulting Engineer' }]),
  ).toEqual([]);
  expect(Coach.roleChecks({ ...base, resumeRole: 'concurrent' }, [base, overlapJob])).toEqual([]);
  expect(Coach.roleChecks({ ...base, kind: 'side' }, [base, overlapJob])).toEqual([]);
});
