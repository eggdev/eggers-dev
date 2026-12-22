import { expect, test } from 'bun:test';

import * as BlankRecords from '@features/studio/model/blank-records';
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
  expect(BlankRecords.isBlankRole(role, 0)).toBe(true);
  expect(BlankRecords.isBlankRole({ ...role, website: '' }, 0)).toBe(true);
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
    expect(BlankRecords.isBlankRole({ ...role, ...change }, 0)).toBe(false);
  }
  expect(BlankRecords.isBlankRole(role, 1)).toBe(false);
});

test('a new project with nothing in it is blank, and a missing "active" reads as off', () => {
  expect(BlankRecords.isBlankProject(project, 0, 0)).toBe(true);
  expect(BlankRecords.isBlankProject({ ...project, active: false }, 0, 0)).toBe(true);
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
    expect(BlankRecords.isBlankProject({ ...project, ...change }, 0, 0)).toBe(false);
  }
  expect(BlankRecords.isBlankProject(project, 1, 0)).toBe(false);
  expect(BlankRecords.isBlankProject(project, 0, 1)).toBe(false);
});

test('only a record this visit added is a candidate, until the owner touches it', () => {
  expect(BlankRecords.isUntouched('from-an-earlier-visit')).toBe(false);
  BlankRecords.markAdded('fresh');
  expect(BlankRecords.isUntouched('fresh')).toBe(true);
  BlankRecords.markTouched('fresh');
  expect(BlankRecords.isUntouched('fresh')).toBe(false);
  // Clearing the field again does not make it a candidate again.
  expect(BlankRecords.isUntouched('fresh')).toBe(false);
});

test('a discarded record is no longer a candidate, and its screen can tell it was discarded', () => {
  BlankRecords.markAdded('left-blank');
  BlankRecords.markDiscarded('left-blank');
  expect(BlankRecords.isUntouched('left-blank')).toBe(false);
  expect(BlankRecords.wasDiscarded('left-blank')).toBe(true);
  expect(BlankRecords.wasDiscarded('deleted-by-hand')).toBe(false);
});
