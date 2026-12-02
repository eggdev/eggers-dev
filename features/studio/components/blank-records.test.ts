import { expect, test } from 'bun:test';

import {
  isBlankProject,
  isBlankRole,
  isUntouched,
  markAdded,
  markDiscarded,
  markTouched,
  wasDiscarded,
} from '@features/studio/components/blank-records';
import type { Project, Role } from '@repo/bank/contract/bank';

const at = '2026-12-01T12:00:00.000Z';
const role: Role = {
  id: 'r1',
  employer: '',
  title: '',
  start: '',
  end: '',
  private: false,
  createdAt: at,
  updatedAt: at,
};
const project: Project = {
  id: 'p1',
  roleId: 'r1',
  name: '',
  context: '',
  action: '',
  result: '',
  learning: '',
  private: false,
  createdAt: at,
  updatedAt: at,
};

test('a new role with nothing in it is blank, and a role saved before the website field reads its missing website as empty', () => {
  expect(isBlankRole(role, 0)).toBe(true);
  expect(isBlankRole({ ...role, website: '' }, 0)).toBe(true);
});

test('a role with any text, date, "Private" mark or project is not blank', () => {
  for (const change of [
    { employer: 'Brambleworks' },
    { title: 'Engineer' },
    { website: 'https://brambleworks.example' },
    { start: '2021-03' },
    { end: '2022-01' },
    { private: true },
  ]) {
    expect(isBlankRole({ ...role, ...change }, 0)).toBe(false);
  }
  expect(isBlankRole(role, 1)).toBe(false);
});

test('a new project with nothing in it is blank, and a missing "active" reads as off', () => {
  expect(isBlankProject(project, 0, 0)).toBe(true);
  expect(isBlankProject({ ...project, active: false }, 0, 0)).toBe(true);
});

test('a project with any part, either switch on, a fact or a technology is not blank', () => {
  for (const change of [
    { name: 'Build cache' },
    { context: 'Slow builds.' },
    { action: 'Shared the cache.' },
    { result: 'Six minutes.' },
    { learning: 'Measure first.' },
    { active: true },
    { private: true },
  ]) {
    expect(isBlankProject({ ...project, ...change }, 0, 0)).toBe(false);
  }
  expect(isBlankProject(project, 1, 0)).toBe(false);
  expect(isBlankProject(project, 0, 1)).toBe(false);
});

test('only a record this visit added is a candidate, until the owner touches it', () => {
  expect(isUntouched('from-an-earlier-visit')).toBe(false);
  markAdded('fresh');
  expect(isUntouched('fresh')).toBe(true);
  markTouched('fresh');
  expect(isUntouched('fresh')).toBe(false);
  // Clearing the field again does not make it a candidate again.
  expect(isUntouched('fresh')).toBe(false);
});

test('a discarded record is no longer a candidate, and its screen can tell it was discarded', () => {
  markAdded('left-blank');
  markDiscarded('left-blank');
  expect(isUntouched('left-blank')).toBe(false);
  expect(wasDiscarded('left-blank')).toBe(true);
  expect(wasDiscarded('deleted-by-hand')).toBe(false);
});
