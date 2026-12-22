import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/role-screen';
import { RoleScreen } from '@features/studio/web/role';
import * as ImportTesting from '@repo/bank/testing/import';

test('the role editor keeps a side project URL and saves only the origin for employer websites', () => {
  const url = 'https://Brambleworks.example/about?ref=cv';
  expect(Screen.roleEdit(ImportTesting.role({ kind: 'job' }), 'website', url)).toEqual({
    value: 'https://brambleworks.example',
    problem: undefined,
  });
  expect(Screen.roleEdit(ImportTesting.role({ kind: 'side' }), 'website', url)).toEqual({
    value: 'https://brambleworks.example/about?ref=cv',
    problem: undefined,
  });
});

test('the role editor flags a reversed date range', () => {
  const role = ImportTesting.role({ start: '2024-04' });
  expect(Screen.roleEdit(role, 'end', '2023-12').problem).toContain(
    'The end comes before the start',
  );
  expect(RoleScreen.props.make({ roleId: 'role', pulseVersion: 0 }).roleId).toBe('role');
});
