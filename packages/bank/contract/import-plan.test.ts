import { expect, test } from 'bun:test';

import type { Project, Role } from '@repo/bank/contract/bank';
import {
  canTick,
  defaultTicks,
  matchingRole,
  previewImport,
  roleKey,
  setTick,
} from '@repo/bank/contract/import-plan';
import type { ImportTarget } from '@repo/bank/contract/import-plan';
import { countsLabel, importSteps, runImport } from '@repo/bank/contract/import-steps';
import type { ImportWriters } from '@repo/bank/contract/import-steps';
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
const minedRole = { ...minedBlock.role, website: 'https://www.quillby.example' };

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
  expect(matchingRole(tree, blockOf(mined).role?.value ?? (existing.valueOf() as never))).toBe(
    existing,
  );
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
  expect(matchingRole(bankTree([role({ start: '2019-05' })], [], []), minedRole)).toBeUndefined();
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
    private: false,
    input: { employer: 'Quillby', website: 'https://www.quillby.example', end: '2022-08' },
  });
  expect(first).toMatchObject({ parent: roleKey, input: { roleId: roleStep?.id, name: 'First' } });
  expect(factA).toMatchObject({ parent: 'p0', input: { projectId: first?.id, text: 'A.' } });
  expect(steps.find((step) => step.label === 'PostgreSQL')).toMatchObject({
    input: { key: 'postgresql', name: 'PostgreSQL' },
  });
  expect(countsLabel(steps)).toBe(
    '1 role, 2 projects, 4 facts, 1 technology, 1 school, 1 certification',
  );
  expect(countsLabel([])).toBe('');
});

/** Writers that stamp an ID where the input leaves it open, and note each call. */
function noting(refuse: (input: { readonly name?: string }) => boolean = () => false) {
  const calls: Array<string> = [];
  const ok =
    (kind: string) =>
    (input: { readonly id?: string; readonly name?: string; readonly projectId?: string }) => {
      if (refuse(input)) {
        return;
      }
      const id = input.id ?? 'pool-id';
      calls.push(`${kind} ${kind === 'technology' ? input.projectId : id}`);
      return { ...input, id };
    };
  const writers: ImportWriters = {
    role: ok('role'),
    project: ok('project'),
    fact: ok('fact'),
    technology: ok('technology'),
    education: ok('education'),
    certification: ok('certification'),
    markPrivate: (mark) => calls.push(`private ${mark.record} ${mark.id}`),
  };
  return { calls, writers };
}

test('a run leaves the first ID to the pool, marks each private item after its add, and skips what is under a refused parent', () => {
  const block = blockWith({
    role: null,
    projects: [
      { name: 'Kept', private: true, facts: [{ text: 'Secret.', private: true }] },
      { name: 'Refused', facts: [{ text: 'Lost.' }], technologies: ['Kafka'] },
    ],
  });
  const preview = previewImport(block, empty, onBank);
  const { calls, writers } = noting((input) => input.name === 'Refused');
  const { steps, failed } = runImport(preview, defaultTicks(preview), writers);
  expect([...failed]).toEqual(['p1', 'p1.f0', 'p1.t0']);
  expect(steps.map((step) => step.id).slice(0, 3)).toEqual([
    'pool-id',
    'pool-id-001',
    'pool-id-002',
  ]);
  expect(calls).toEqual([
    'project pool-id',
    'private project pool-id',
    'fact pool-id-001',
    'private fact pool-id-001',
    'education pool-id-004',
    'certification pool-id-005',
    'private certification pool-id-005',
  ]);
});

test('when the pool refuses the first add, nothing else runs', () => {
  const preview = previewImport(blockOf(mined), empty, onBank);
  const { calls, writers } = noting((input) => input.name === undefined);
  const { steps, failed } = runImport(preview, defaultTicks(preview), writers);
  expect(calls).toEqual([]);
  expect(failed.size).toBe(steps.length);
  expect(runImport(preview, new Set(), writers).steps).toEqual([]);
});
