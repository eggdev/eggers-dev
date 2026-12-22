import { afterAll, expect, test } from 'bun:test';

import * as TypeErrors from '@repo/sync/testing/type-errors';

afterAll(TypeErrors.removeTypeFixtures);

test('presentation rejects undeclared record fields at compile time', async () => {
  const errors = await TypeErrors.typeErrors(`
    import * as Groups from '@repo/sync/contract/groups';
    import * as Presentation from '@repo/sync/contract/presentation';
    import * as ContractRecord from '@repo/sync/contract/record';

    const testGroup = Groups.defineGroup('org');
    const item = ContractRecord.record('Item', {
      fields: { id: 'string', title: 'string' },
      groups: [testGroup.ofScope],
    });

    export const broken = Presentation.presentation(item, {
      archetype: 'triage-stream',
      lead: ['nonexistent'],
      secondary: [],
      directEdits: [],
      chromeDeleted: ['borders'],
      detailOpensAs: { web: 'side pane', native: 'sheet' },
    });
  `);

  expect(errors.length).toBeGreaterThan(0);
  expect(errors.join('\n')).toContain('nonexistent');
});
