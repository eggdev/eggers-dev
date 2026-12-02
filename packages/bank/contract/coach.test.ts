import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import {
  currentSuggestion,
  hasMeasure,
  hidesTheOwner,
  isPersonalChange,
  projectChecks,
  roleChecks,
  vaguePhraseOf,
} from '@repo/bank/contract/coach';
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
  expect(projectChecks(strong, [fact('f1', 'Cut the wait from 40 minutes to 6.')])).toEqual([]);
});

test('each weak part gets its check, with a plain fix', () => {
  const weak = project({
    action: 'We worked on the test runner.',
    result: 'Tests got faster.',
    learning: 'Caching matters.',
  });
  const checks = projectChecks(weak, [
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
  expect(keys(projectChecks(project({}), []))).toEqual([
    'result-measure',
    'learning-personal',
    'scope',
  ]);
});

test('the plain checks read words', () => {
  expect(hasMeasure('Doubled the signups.')).toBe(true);
  expect(hasMeasure('Cut it by 40%.')).toBe(true);
  expect(hasMeasure('Made it faster.')).toBe(false);
  expect(hidesTheOwner('We shipped it.')).toBe(true);
  expect(hidesTheOwner('We shipped it, and I wrote the tests.')).toBe(false);
  expect(isPersonalChange('I now write the test first.')).toBe(true);
  expect(isPersonalChange('Tests matter.')).toBe(false);
  expect(vaguePhraseOf('I was Responsible for  the queue.')).toBe('responsible for');
  expect(vaguePhraseOf('Built the queue.')).toBeUndefined();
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
  expect(keys(roleChecks(role))).toEqual(['standard-title']);
  expect(roleChecks({ ...role, standardTitle: 'Senior Software Engineer' })).toEqual([]);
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
  expect(roleChecks(side)).toEqual([]);
  expect(keys(roleChecks({ ...side, kind: 'job' }))).toEqual(['standard-title']);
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
  expect(currentSuggestion(suggestion, 'Tests got faster.')).toBe(suggestion);
  expect(currentSuggestion(suggestion, 'Tests got much faster.')).toBeUndefined();
  expect(currentSuggestion({ ...suggestion, state: 'writing' }, 'Other text.')).toBeUndefined();
  expect(currentSuggestion(undefined, '')).toBeUndefined();
});
