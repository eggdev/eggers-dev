import { expect, test } from 'bun:test';

import * as ImportPlan from '@repo/bank/contract/import-plan';
import * as ImportRun from '@repo/bank/contract/import-run';
import type { Held, ImportWriters } from '@repo/bank/contract/import-run';
import type { ImportStep } from '@repo/bank/contract/import-steps';
import * as Tree from '@repo/bank/contract/tree';
import * as ImportTesting from '@repo/bank/testing/import';

const empty = Tree.bankTree([], [], []);
const onBank = { kind: 'bank' } as const;

/** The mined block with some fields changed, read. */
const blockWith = (fields: globalThis.Record<string, unknown>) =>
  ImportTesting.blockOf(
    JSON.stringify({ ...structuredClone(ImportTesting.minedBlock), ...fields }),
  );

type Input = {
  readonly id?: string;
  readonly name?: string;
  readonly text?: string;
  readonly projectId?: string;
  readonly key?: string;
  readonly private?: boolean;
  readonly roleId?: string;
};

/**
 * A bank of records by ID, and writers that put each add there as the pool
 * shows it at once. `refuse` names the inputs that the pool refuses. Each
 * run notes its call, with "private" when its input asks for the mark.
 */
function fakeBank(
  options: { readonly refuse?: (input: Input) => boolean; readonly newId?: () => string } = {},
) {
  const held = new Map<string, { id: string; private: boolean; status?: string }>();
  const calls: string[] = [];
  const inputs: Input[] = [];
  let transactions = 0;
  const add =
    (kind: string) =>
    (input: Input): { transactionId: string; input: unknown } => {
      transactions += 1;
      const transactionId = `t${transactions}`;
      inputs.push(input);
      if (options.refuse?.(input)) {
        calls.push(`refused ${kind}`);
        return { transactionId, input: undefined };
      }
      const id =
        kind === 'technology'
          ? `${input.projectId}:${input.key}`
          : (input.id ?? options.newId?.() ?? 'pool-id');
      calls.push(`${kind} ${id}${input.private ? ' private' : ''}`);
      held.set(
        id,
        kind === 'technology'
          ? { id, private: false, status: 'confirmed' }
          : { id, private: input.private ?? false },
      );
      return { transactionId, input: { ...input, id } };
    };
  const writers: ImportWriters = {
    role: add('role'),
    project: add('project'),
    fact: add('fact'),
    technology: add('technology'),
    education: add('education'),
    certification: add('certification'),
  };
  const heldOf = (step: ImportStep): Held => held.get(step.id);
  return { held, calls, inputs, writers, heldOf };
}

test('a run leaves the first ID to the pool, adds each private item as private, and skips what is under a refused parent', () => {
  const block = blockWith({
    role: null,
    projects: [
      { name: 'Kept', private: true, facts: [{ text: 'Secret.', private: true }] },
      { name: 'Refused', facts: [{ text: 'Lost.' }], technologies: ['Kafka'] },
    ],
  });
  const preview = ImportPlan.previewImport(block, empty, onBank);
  const bank = fakeBank({ refuse: (input) => input.name === 'Refused' });
  const { steps, failed, sent } = ImportRun.runImport(
    preview,
    ImportPlan.defaultTicks(preview),
    bank.writers,
  );
  expect([...failed]).toEqual(['p1', 'p1.f0', 'p1.t0']);
  expect(steps.map((step) => step.id).slice(0, 3)).toEqual([
    'pool-id',
    'pool-id-001',
    'pool-id-002',
  ]);
  expect(bank.calls).toEqual([
    'project pool-id private',
    'fact pool-id-001 private',
    'refused project',
    'education pool-id-004',
    'certification pool-id-005 private',
  ]);
  // Each step is one transaction, a private one included.
  expect(sent.get('p0')).toHaveLength(1);
  expect(sent.get('e0')).toHaveLength(1);
});

test('when the pool refuses the first add, nothing else runs', () => {
  const preview = ImportPlan.previewImport(
    ImportTesting.blockOf(JSON.stringify(ImportTesting.minedBlock)),
    empty,
    onBank,
  );
  const bank = fakeBank({
    refuse: (input) => input.name === undefined && input.text === undefined,
  });
  const { steps, failed } = ImportRun.runImport(
    preview,
    ImportPlan.defaultTicks(preview),
    bank.writers,
  );
  expect(bank.calls).toEqual(['refused role']);
  expect(failed.size).toBe(steps.length);
  expect(ImportRun.runImport(preview, new Set(), bank.writers).steps).toEqual([]);
});

test('a retry after the pool refused the first add asks the pool for a new ID, and never sends an empty ID or parent', () => {
  const preview = ImportPlan.previewImport(
    ImportTesting.blockOf(JSON.stringify(ImportTesting.minedBlock)),
    empty,
    onBank,
  );
  let refusing = 2;
  let stamps = 0;
  const bank = fakeBank({
    // The pool refuses the role twice, then takes it.
    refuse: (input) => input.roleId === undefined && 'employer' in input && refusing-- > 0,
    newId: () => `stamp-${++stamps}`,
  });
  const first = ImportRun.runImport(preview, ImportPlan.defaultTicks(preview), bank.writers);
  expect(first.base).toBeUndefined();
  const second = ImportRun.retryImport(first, bank.writers, bank.heldOf);
  expect(second.base).toBeUndefined();
  const third = ImportRun.retryImport(second, bank.writers, bank.heldOf);
  expect(third.base).toBe('stamp-1');
  expect(third.failed.size).toBe(0);
  const role = third.steps.find((step) => step.kind === 'role');
  const project = third.steps.find((step) => step.kind === 'project');
  expect(role?.id).toBe('stamp-1');
  expect(project?.kind === 'project' && project.input).toMatchObject({
    id: 'stamp-1-001',
    roleId: 'stamp-1',
  });
  // No input ever named an empty ID or an empty role, and each refused try sent only the role.
  expect(bank.inputs.some((input) => input.id === '' || input.roleId === '')).toBe(false);
  expect(bank.calls.slice(0, 2)).toEqual(['refused role', 'refused role']);
  expect(bank.calls).toContain('project stamp-1-001');
});

test('a private item goes in "Private" in the one transaction that adds it', () => {
  const certification = blockWith({ role: null, projects: [], education: [] });
  const preview = ImportPlan.previewImport(certification, empty, onBank);
  const bank = fakeBank();
  const run = ImportRun.runImport(preview, ImportPlan.defaultTicks(preview), bank.writers);
  const [step] = run.steps;
  expect(step?.kind === 'certification' && step.input.private).toBe(true);
  expect(bank.calls).toEqual(['certification pool-id private']);
  expect(run.sent.get('c0')).toHaveLength(1);
  expect(bank.held.get('pool-id')?.private).toBe(true);
  // While the server has not answered, the item is sending; then it is added.
  expect(ImportRun.stepStates(run, bank.heldOf, new Set(run.sent.get('c0'))).get('c0')).toBe(
    'sending',
  );
  expect(ImportRun.stepStates(run, bank.heldOf, new Set()).get('c0')).toBe('added');
});

test('a retry after a partial failure adds only what is missing, under the original parents, and nothing twice', () => {
  const block = blockWith({
    role: null,
    projects: [
      { name: 'Planner', technologies: ['Kafka'], facts: [{ text: 'A.' }, { text: 'B.' }] },
    ],
  });
  const preview = ImportPlan.previewImport(block, empty, onBank);
  const bank = fakeBank();
  const run = ImportRun.runImport(preview, ImportPlan.defaultTicks(preview), bank.writers);
  const project = run.steps.find((step) => step.kind === 'project');
  const factB = run.steps.find((step) => step.label === 'B.');
  // The server refused the second fact, so it left the bank.
  bank.held.delete(factB?.id ?? '');
  expect(ImportRun.stepStates(run, bank.heldOf, new Set()).get('p0.f1')).toBe('missing');
  bank.calls.length = 0;
  const again = ImportRun.retryImport(run, bank.writers, bank.heldOf);
  expect(bank.calls).toEqual([`fact ${factB?.id}`]);
  expect(factB?.kind === 'fact' && factB.input.projectId).toBe(project?.id ?? '');
  expect([...again.failed]).toEqual([]);
  // Everything is in the bank now, and a second retry runs nothing.
  expect(
    [...ImportRun.stepStates(run, bank.heldOf, new Set()).values()].every(
      (state) => state === 'added',
    ),
  ).toBe(true);
  bank.calls.length = 0;
  ImportRun.retryImport(run, bank.writers, bank.heldOf);
  expect(bank.calls).toEqual([]);
});

test('a retry runs no child of a parent that the pool refuses again', () => {
  const block = blockWith({ role: null, education: [], certifications: [] });
  const preview = ImportPlan.previewImport(block, empty, onBank);
  const bank = fakeBank();
  const run = ImportRun.runImport(preview, ImportPlan.defaultTicks(preview), bank.writers);
  bank.held.clear();
  const refusing = fakeBank({ refuse: (input) => input.name !== undefined });
  const again = ImportRun.retryImport(run, refusing.writers, refusing.heldOf);
  expect(refusing.calls).toEqual(['refused project']);
  expect([...again.failed]).toEqual(run.steps.map((step) => step.key));
});
