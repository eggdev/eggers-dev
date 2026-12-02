import { expect, test } from 'bun:test';

import type { Project, Role } from '@repo/bank/contract/bank';
import {
  canTick,
  defaultTicks,
  matchingRoles,
  pickARole,
  previewChanged,
  previewImport,
  roleKey,
  setTick,
} from '@repo/bank/contract/import-plan';
import type { ImportTarget } from '@repo/bank/contract/import-plan';
import { countsLabel, importSteps } from '@repo/bank/contract/import-steps';
import { bankTree } from '@repo/bank/contract/tree';
import { blockOf, minedBlock } from '@repo/bank/testing/import';

const at = '2026-12-01T12:00:00.000Z';

const role = (fields: Partial<Role>): Role => ({
  id: 'r1',
  employer: 'Quillby',
  title: 'Engineer',
  start: '2019-04',
  end: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

const project = (fields: Partial<Project>): Project => ({
  id: 'p-old',
  roleId: 'r1',
  name: 'Route planner rewrite',
  context: '',
  action: '',
  result: '',
  learning: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

const onBank: ImportTarget = { kind: 'bank' };
const empty = bankTree([], [], []);
const mined = JSON.stringify(minedBlock);
const minedRole = {
  ...minedBlock.role,
  kind: 'job' as const,
  website: 'https://www.quillby.example',
};

/** The mined block with its role and projects changed, read. */
const blockWith = (fields: Record<string, unknown>) =>
  blockOf(JSON.stringify({ ...structuredClone(minedBlock), ...fields }));

test('on an empty bank, every item without a problem is ticked, except a fact that waits on its question', () => {
  const preview = previewImport(blockOf(mined), empty, onBank);
  expect(preview.role?.match).toBeUndefined();
  expect([...defaultTicks(preview)].toSorted()).toEqual([
    'c0',
    'e0',
    'p0',
    'p0.f0',
    'p0.t0',
    'p0.t1',
    roleKey,
  ]);
  // The question of the fact shows under it.
  expect(preview.projects[0]?.facts[1]?.value.question).toBe(
    'Is 300 hours a week the right number?',
  );
});

test('a role with the same employer, in any case and spacing, and the same start matches, and is not added', () => {
  const existing = role({ employer: '  quill by ' });
  const tree = bankTree([existing, role({ id: 'r2', start: '2018-01' })], [], []);
  expect(matchingRoles(tree, minedRole)).toEqual([existing]);
  const preview = previewImport(blockOf(mined), tree, onBank);
  expect(preview.role?.match).toBe(existing);
  expect(preview.home).toBe(existing);
  const ticks = defaultTicks(preview);
  expect(ticks.has(roleKey)).toBe(false);
  expect(canTick(preview, ticks, roleKey)).toBe(false);
  const steps = importSteps(preview, ticks, 'base');
  expect(steps.map((step) => step.kind)).not.toContain('role');
  const added = steps.find((step) => step.kind === 'project');
  expect(added?.kind === 'project' && added.input.roleId).toBe('r1');
  // Another start is another role.
  expect(matchingRoles(bankTree([role({ start: '2019-05' })], [], []), minedRole)).toEqual([]);
});

test('a project whose name is in its role already is flagged and unticked, and the owner may tick it', () => {
  const tree = bankTree([role({})], [project({ name: 'ROUTE planner rewrite' })], []);
  const preview = previewImport(blockOf(mined), tree, onBank);
  const [first] = preview.projects;
  expect(first?.exists).toBe(true);
  const ticks = defaultTicks(preview);
  expect(ticks.has('p0')).toBe(false);
  expect(ticks.has('p0.f0')).toBe(false);
  expect(canTick(preview, ticks, 'p0')).toBe(true);
  // Ticking it ticks its technologies and its facts for the bank.
  const ticked = setTick(preview, ticks, 'p0', true);
  expect(['p0', 'p0.t0', 'p0.t1', 'p0.f0'].every((key) => ticked.has(key))).toBe(true);
  expect(ticked.has('p0.f1')).toBe(false);
});

test('on a role screen the projects go to that role, and the block role, schools and certifications are left out', () => {
  const target = role({ id: 'r9', employer: 'Fernwick', start: '2010-01' });
  const tree = bankTree([target], [project({ roleId: 'r9', name: 'Route Planner Rewrite' })], []);
  const preview = previewImport(blockOf(mined), tree, { kind: 'role', role: target });
  expect(preview.role).toBeNull();
  expect(preview.education).toEqual([]);
  expect(preview.certifications).toEqual([]);
  expect(preview.ignored).toEqual([
    'The role in this block is left out. Its projects go to this role.',
    'Schools and certifications are left out here. Import them from the knowledge bank.',
  ]);
  expect(preview.projects[0]?.exists).toBe(true);
  const ticks = setTick(preview, defaultTicks(preview), 'p0', true);
  const steps = importSteps(preview, ticks, 'base');
  expect(steps.map((step) => step.kind)).toEqual(['project', 'fact', 'technology', 'technology']);
  expect(steps[0]?.kind === 'project' && steps[0].input.roleId).toBe('r9');
});

test('a role with a problem cannot go in, and its projects say to fix the role first', () => {
  const block = blockWith({ role: { ...minedBlock.role, end: 'confirm' } });
  const preview = previewImport(block, empty, onBank);
  expect(preview.projects[0]?.blocked).toBe(
    'Fix the role first. Its projects would lose their role.',
  );
  const ticks = defaultTicks(preview);
  expect([...ticks].toSorted()).toEqual(['c0', 'e0']);
  expect(canTick(preview, ticks, roleKey)).toBe(false);
  expect(canTick(preview, ticks, 'p0')).toBe(false);
  expect(setTick(preview, ticks, 'p0', true)).toBe(ticks);
  // On a role screen the block's role is left out, so its problem blocks nothing.
  const onRole = previewImport(block, bankTree([role({})], [], []), {
    kind: 'role',
    role: role({}),
  });
  expect(onRole.projects[0]?.blocked).toBeUndefined();
  expect(defaultTicks(onRole).has('p0')).toBe(true);
});

test('an item with a problem is never ticked; unticking a project or a new role unticks what is under it', () => {
  const block = blockWith({
    projects: [{ ...minedBlock.projects[0], technologies: ['Kafka', ''], facts: [{ text: '' }] }],
  });
  const preview = previewImport(block, empty, onBank);
  const ticks = defaultTicks(preview);
  expect(ticks.has('p0.t1')).toBe(false);
  expect(canTick(preview, ticks, 'p0.t1')).toBe(false);
  expect(canTick(preview, ticks, 'p0.f0')).toBe(false);
  const noProject = setTick(preview, ticks, 'p0', false);
  expect(noProject.has('p0.t0')).toBe(false);
  expect(canTick(preview, noProject, 'p0.t0')).toBe(false);
  const noRole = setTick(preview, ticks, roleKey, false);
  expect([...noRole].filter((key) => key.startsWith('p'))).toEqual([]);
  expect(canTick(preview, noRole, 'p0')).toBe(false);
  expect(setTick(preview, noRole, roleKey, true).has('p0.t0')).toBe(true);
});

test('a block with no role adds its projects to no employer, and matches names there', () => {
  const block = blockWith({ role: null });
  const tree = bankTree([], [project({ roleId: '', name: 'route planner rewrite' })], []);
  const preview = previewImport(block, tree, onBank);
  expect(preview.projects[0]?.exists).toBe(true);
  const steps = importSteps(preview, setTick(preview, defaultTicks(preview), 'p0', true), 'base');
  expect(steps[0]?.kind === 'project' && steps[0].input.roleId).toBe('');
  expect(steps[0]?.kind === 'project' && steps[0].parent).toBeUndefined();
});

test('the commands of an Add keep the order of the block, with IDs given out in sorted order', () => {
  const block = blockWith({
    projects: [
      { name: 'First', facts: [{ text: 'A.' }, { text: 'B.' }, { text: 'C.', private: true }] },
      { name: 'Second', private: true, technologies: ['Postgres'], facts: [{ text: 'D.' }] },
    ],
  });
  const preview = previewImport(block, empty, onBank);
  const steps = importSteps(preview, defaultTicks(preview), 'f3a9');
  expect(steps.map((step) => `${step.kind}:${step.label}`)).toEqual([
    'role:Quillby',
    'project:First',
    'fact:A.',
    'fact:B.',
    'fact:C.',
    'project:Second',
    'fact:D.',
    'technology:PostgreSQL',
    'education:Fernwick University',
    'certification:Cloud Architect',
  ]);
  // The pool's ID goes to the first record, and each later one derives from it, in order.
  const ids = steps.filter((step) => step.kind !== 'technology').map((step) => step.id);
  expect(ids.slice(0, 3)).toEqual(['f3a9', 'f3a9-001', 'f3a9-002']);
  expect(ids).toEqual(ids.toSorted((a, b) => a.localeCompare(b)));
  expect(steps[7]?.id).toBe('f3a9-005:postgresql');
  const [roleStep, first, factA] = steps;
  expect(roleStep).toMatchObject({
    kind: 'role',
    input: {
      employer: 'Quillby',
      website: 'https://www.quillby.example',
      end: '2022-08',
      private: false,
    },
  });
  expect(first).toMatchObject({ parent: roleKey, input: { roleId: roleStep?.id, name: 'First' } });
  expect(factA).toMatchObject({
    parent: 'p0',
    input: { projectId: first?.id, text: 'A.', private: false },
  });
  // A private item carries its mark in its add.
  expect(steps[4]).toMatchObject({ kind: 'fact', input: { text: 'C.', private: true } });
  expect(steps[5]).toMatchObject({ kind: 'project', input: { name: 'Second', private: true } });
  expect(steps.find((step) => step.label === 'PostgreSQL')).toMatchObject({
    input: { key: 'postgresql', name: 'PostgreSQL' },
  });
  expect(countsLabel(steps)).toBe(
    '1 role, 2 projects, 4 facts, 1 technology, 1 school, 1 certification',
  );
  expect(countsLabel([])).toBe('');
});

test('when two roles match, the preview picks neither, and the projects wait for the role screen', () => {
  const tree = bankTree([role({ id: 'r1' }), role({ id: 'r2', employer: 'QUILLBY' })], [], []);
  const preview = previewImport(blockOf(mined), tree, onBank);
  expect(preview.role?.match).toBeUndefined();
  expect(preview.role?.ambiguous.map((item) => item.id).toSorted()).toEqual(['r1', 'r2']);
  expect(preview.home).toBeUndefined();
  expect(preview.projects[0]?.blocked).toBe(pickARole);
  const ticks = defaultTicks(preview);
  expect([...ticks].toSorted()).toEqual(['c0', 'e0']);
  expect(canTick(preview, ticks, roleKey)).toBe(false);
  expect(canTick(preview, ticks, 'p0')).toBe(false);
  expect(importSteps(preview, ticks, 'base').map((step) => step.kind)).toEqual([
    'education',
    'certification',
  ]);
});

test('a preview built again says when the role, the match or a project of the same name changed', () => {
  const block = blockOf(mined);
  const before = previewImport(block, empty, onBank);
  expect(previewChanged(before, previewImport(block, empty, onBank))).toBe(false);
  // A role with the same employer and start came in since the check.
  const matched = bankTree([role({})], [], []);
  expect(previewChanged(before, previewImport(block, matched, onBank))).toBe(true);
  // A project of the same name came into the matched role.
  const named = bankTree([role({})], [project({})], []);
  expect(
    previewChanged(previewImport(block, matched, onBank), previewImport(block, named, onBank)),
  ).toBe(true);
  // A second role with the same employer and start makes the match doubtful.
  const doubled = bankTree([role({}), role({ id: 'r2' })], [], []);
  expect(
    previewChanged(previewImport(block, matched, onBank), previewImport(block, doubled, onBank)),
  ).toBe(true);
});

test('a role matches only a role of its own kind, and a side role adds with its kind', () => {
  const job = role({ employer: 'Quillby' });
  const side = role({ id: 'r-side', kind: 'side', employer: 'Quillby' });
  const sideRole = { ...minedRole, kind: 'side' as const };
  expect(matchingRoles(bankTree([job, side], [], []), minedRole)).toEqual([job]);
  expect(matchingRoles(bankTree([job, side], [], []), sideRole)).toEqual([side]);
  expect(matchingRoles(bankTree([job], [], []), sideRole)).toEqual([]);
  // A role saved before kinds is a job.
  expect(matchingRoles(bankTree([side], [], []), minedRole)).toEqual([]);

  const block = blockWith({
    role: { kind: 'side', employer: 'Basketball', title: 'Creator', start: '2024-03' },
  });
  const preview = previewImport(block, bankTree([job], [], []), onBank);
  expect(preview.role?.match).toBeUndefined();
  expect(preview.role?.problems).toEqual([]);
  // No standard title, legal name or location: a side role needs none.
  expect(preview.role?.hints).toEqual([]);
  const steps = importSteps(preview, defaultTicks(preview), 'base');
  const added = steps.find((step) => step.kind === 'role');
  expect(added?.kind === 'role' && added.input).toMatchObject({
    kind: 'side',
    employer: 'Basketball',
    title: 'Creator',
    standardTitle: '',
    legalName: '',
    location: '',
  });
  const placed = steps.find((step) => step.kind === 'project');
  expect(placed?.kind === 'project' && placed.input.roleId).toBe('base');
});
