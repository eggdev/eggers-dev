import { expect, test } from 'bun:test';

import { defaultTicks, previewImport } from '@repo/bank/contract/import-plan';
import { retryImport, runImport, stepStates } from '@repo/bank/contract/import-run';
import type { Held, ImportWriters } from '@repo/bank/contract/import-run';
import type { ImportStep } from '@repo/bank/contract/import-steps';
import { bankTree } from '@repo/bank/contract/tree';
import { blockOf, minedBlock } from '@repo/bank/testing/import';

const empty = bankTree([], [], []);
const onBank = { kind: 'bank' } as const;

/** The mined block with some fields changed, read. */
const blockWith = (fields: Record<string, unknown>) =>
  blockOf(JSON.stringify({ ...structuredClone(minedBlock), ...fields }));

type Input = {
  readonly id?: string;
  readonly name?: string;
  readonly text?: string;
  readonly projectId?: string;
  readonly key?: string;
};

/**
 * A bank of records by ID, and writers that put each add there as the pool
 * shows it at once. `refuse` names the inputs that the pool refuses, and
 * `markFails` the marks that the server will refuse. Each run notes its call.
 */
function fakeBank(
  options: {
    readonly refuse?: (input: Input) => boolean;
    readonly markFails?: (id: string) => boolean;
  } = {},
) {
  const held = new Map<string, { private: boolean; status?: string }>();
  const calls: Array<string> = [];
  let transactions = 0;
  const add =
    (kind: string) =>
    (input: Input): { transactionId: string; input: unknown } => {
      transactions += 1;
      const transactionId = `t${transactions}`;
      if (options.refuse?.(input)) {
        calls.push(`refused ${kind}`);
        return { transactionId, input: undefined };
      }
      const id =
        kind === 'technology' ? `${input.projectId}:${input.key}` : (input.id ?? 'pool-id');
      calls.push(`${kind} ${id}`);
      held.set(
        id,
        kind === 'technology' ? { private: false, status: 'confirmed' } : { private: false },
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
    markPrivate: (mark) => {
      transactions += 1;
      calls.push(`private ${mark.record} ${mark.id}`);
      const record = held.get(mark.id);
      if (record && !options.markFails?.(mark.id)) {
        record.private = true;
      }
      return `t${transactions}`;
    },
  };
  const heldOf = (step: ImportStep): Held => held.get(step.id);
  return { held, calls, writers, heldOf };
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
  const bank = fakeBank({ refuse: (input) => input.name === 'Refused' });
  const { steps, failed, sent } = runImport(preview, defaultTicks(preview), bank.writers);
  expect([...failed]).toEqual(['p1', 'p1.f0', 'p1.t0']);
  expect(steps.map((step) => step.id).slice(0, 3)).toEqual([
    'pool-id',
    'pool-id-001',
    'pool-id-002',
  ]);
  expect(bank.calls).toEqual([
    'project pool-id',
    'private project pool-id',
    'fact pool-id-001',
    'private fact pool-id-001',
    'refused project',
    'education pool-id-004',
    'certification pool-id-005',
    'private certification pool-id-005',
  ]);
  // Each step keeps its transactions: a private item has its add and its mark.
  expect(sent.get('p0')).toHaveLength(2);
  expect(sent.get('e0')).toHaveLength(1);
});

test('when the pool refuses the first add, nothing else runs', () => {
  const preview = previewImport(blockOf(JSON.stringify(minedBlock)), empty, onBank);
  const bank = fakeBank({
    refuse: (input) => input.name === undefined && input.text === undefined,
  });
  const { steps, failed } = runImport(preview, defaultTicks(preview), bank.writers);
  expect(bank.calls).toEqual(['refused role']);
  expect(failed.size).toBe(steps.length);
  expect(runImport(preview, new Set(), bank.writers).steps).toEqual([]);
});

test('a private item whose mark the server refuses is not added, and a retry sends only the mark', () => {
  const bank = fakeBank({ markFails: () => true });
  const certification = blockWith({ role: null, projects: [], education: [] });
  const certificationPreview = previewImport(certification, empty, onBank);
  const run = runImport(certificationPreview, defaultTicks(certificationPreview), bank.writers);
  const [step] = run.steps;
  expect(step).toMatchObject({ kind: 'certification', private: true });
  // While the server has not answered the mark, the item is sending, not added.
  const waiting = new Set(run.sent.get('c0'));
  expect(stepStates(run, bank.heldOf, waiting).get('c0')).toBe('sending');
  // The server answered and refused the mark: the record is in the bank, public, so it is not added.
  expect(stepStates(run, bank.heldOf, new Set()).get('c0')).toBe('missing');
  const fixed = fakeBank();
  for (const [id, record] of bank.held) {
    fixed.held.set(id, record);
  }
  const again = retryImport(run.steps, fixed.writers, fixed.heldOf);
  expect(fixed.calls).toEqual([`private certification ${step?.id}`]);
  expect(stepStates(again, fixed.heldOf, new Set()).get('c0')).toBe('added');
});

test('a retry after a partial failure adds only what is missing, under the original parents, and nothing twice', () => {
  const block = blockWith({
    role: null,
    projects: [
      { name: 'Planner', technologies: ['Kafka'], facts: [{ text: 'A.' }, { text: 'B.' }] },
    ],
  });
  const preview = previewImport(block, empty, onBank);
  const bank = fakeBank();
  const run = runImport(preview, defaultTicks(preview), bank.writers);
  const project = run.steps.find((step) => step.kind === 'project');
  const factB = run.steps.find((step) => step.label === 'B.');
  // The server refused the second fact, so it left the bank.
  bank.held.delete(factB?.id ?? '');
  expect(stepStates(run, bank.heldOf, new Set()).get('p0.f1')).toBe('missing');
  bank.calls.length = 0;
  const again = retryImport(run.steps, bank.writers, bank.heldOf);
  expect(bank.calls).toEqual([`fact ${factB?.id}`]);
  expect(factB?.kind === 'fact' && factB.input.projectId).toBe(project?.id ?? '');
  expect([...again.failed]).toEqual([]);
  // Everything is in the bank now, and a second retry runs nothing.
  expect(
    [...stepStates(run, bank.heldOf, new Set()).values()].every((state) => state === 'added'),
  ).toBe(true);
  bank.calls.length = 0;
  retryImport(run.steps, bank.writers, bank.heldOf);
  expect(bank.calls).toEqual([]);
});

test('a retry runs no child of a parent that the pool refuses again', () => {
  const block = blockWith({ role: null, education: [], certifications: [] });
  const preview = previewImport(block, empty, onBank);
  const bank = fakeBank();
  const run = runImport(preview, defaultTicks(preview), bank.writers);
  bank.held.clear();
  const refusing = fakeBank({ refuse: (input) => input.name !== undefined });
  const again = retryImport(run.steps, refusing.writers, refusing.heldOf);
  expect(refusing.calls).toEqual(['refused project']);
  expect([...again.failed]).toEqual(run.steps.map((step) => step.key));
});
