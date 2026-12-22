import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/bank-import-screen';
import { BankImportScreen } from '@features/studio/web/bank-import';
import * as Plan from '@repo/bank/contract/import-plan';
import * as Steps from '@repo/bank/contract/import-steps';
import * as Tree from '@repo/bank/contract/tree';
import * as ImportTesting from '@repo/bank/testing/import';

const empty = {
  tree: ImportTesting.empty,
  credentials: { education: [], certifications: [] },
  roleId: '',
};

test('a fenced v1 block previews on the bank and editing the paste invalidates its selection', () => {
  const fence = '```';
  const text = `${fence}bank-import\n${JSON.stringify(ImportTesting.minedBlock)}\n${fence}`;
  const checked = Screen.checkBlock(text, empty);
  expect(checked.problem).toBeNull();
  expect(checked.ticks).toContain(Plan.roleKey);
  expect(checked.ticks).not.toContain('p0.f1');
  expect(Screen.currentPreview({ checked: checked.checked, text })?.source).toBe('quillby-routing');
  expect(Screen.currentPreview({ checked: checked.checked, text: `${text} ` })).toBeNull();
});

test('a role import drops the source role, identifies duplicate projects, and returns to the target', () => {
  const role = ImportTesting.role({ id: 'target' });
  const existing = ImportTesting.project({ name: 'route planner rewrite', roleId: 'target' });
  const snapshot = { ...empty, roleId: role.id, tree: Tree.bankTree([role], [existing], []) };
  const text = JSON.stringify(ImportTesting.minedBlock);
  const checked = Screen.checkBlock(text, snapshot);
  const preview = Screen.currentPreview({ checked: checked.checked, text });
  if (!preview) {
    throw new Error('Expected a preview.');
  }
  expect(preview.ignored).toContain(
    'The role in this block is left out. Its projects go to this role.',
  );
  expect(checked.ticks).not.toContain('p0');
  expect(
    Screen.placeAfter(preview, {
      steps: Steps.importSteps(preview, new Set(checked.ticks), 'seed'),
      failed: new Set(),
    }),
  ).toBe(role.id);
  expect(BankImportScreen.props.make({ pulseVersion: 0, roleId: role.id }).roleId).toBe(role.id);
});
