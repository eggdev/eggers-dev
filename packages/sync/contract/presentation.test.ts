import { expect, test } from 'bun:test';

import * as Groups from '@repo/sync/contract/groups';
import * as Presentation from '@repo/sync/contract/presentation';
import * as ContractRecord from '@repo/sync/contract/record';

const testGroup = Groups.defineGroup('org');

const sampleRecord = ContractRecord.record('Task', {
  fields: {
    id: 'string',
    title: 'string',
    status: 'string',
    updatedAt: 'string',
  },
  groups: [testGroup.ofScope],
});

const validDefinition = {
  archetype: 'triage-stream' as const,
  lead: ['title'] as const,
  secondary: ['status', 'updatedAt'] as const,
  directEdits: [{ field: 'status' as const, affordance: 'inline picker' }],
  chromeDeleted: ['row card borders'],
  detailOpensAs: { web: 'side pane', native: 'detent form sheet' },
  specimen: 'sheet-dismissal',
};

test('presentation creates a frozen declaration and satisfies isPresentation', () => {
  const declared = Presentation.presentation(sampleRecord, validDefinition);

  expect(Presentation.isPresentation(declared)).toBe(true);
  expect(Object.isFrozen(declared)).toBe(true);
  expect(declared).toMatchObject({
    kind: 'presentation',
    record: 'Task',
    archetype: 'triage-stream',
    lead: ['title'],
    specimen: 'sheet-dismissal',
  });
  expect(Presentation.isPresentation({ kind: 'record', name: 'Task' })).toBe(false);
});

test('presentation rejects empty lead, empty chromeDeleted, and out-of-range chrome budgets', () => {
  expect(() => Presentation.presentation(sampleRecord, { ...validDefinition, lead: [] })).toThrow(
    'empty `lead`',
  );
  expect(() =>
    Presentation.presentation(sampleRecord, { ...validDefinition, chromeDeleted: [] }),
  ).toThrow('empty `chromeDeleted`');
  expect(() =>
    Presentation.presentation(sampleRecord, {
      ...validDefinition,
      chromeBudget: { desktopMaxRatio: 1.5, mobileMaxRatio: 0.2 },
    }),
  ).toThrow('desktopMaxRatio');
});
