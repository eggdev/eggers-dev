import { expect, test } from 'bun:test';

import { roleDetail, roleTitle } from '@features/studio/components/resume-roles';
import type { Role } from '@repo/bank/contract/bank';

const at = '2026-12-01T00:00:00.000Z';
const plain: Role = {
  id: 'r1',
  employer: 'Acme',
  title: 'Staff engineer',
  start: '2020-01',
  end: '',
  private: false,
  createdAt: at,
  updatedAt: at,
};

test('a role shows the standard title first, with its own title where the two differ', () => {
  expect(roleTitle({ ...plain, standardTitle: 'Senior Software Engineer' })).toBe(
    'Senior Software Engineer (Staff engineer)',
  );
  expect(roleTitle(plain)).toBe('Staff engineer');
  expect(roleTitle({ ...plain, standardTitle: 'staff engineer' })).toBe('staff engineer');
  expect(roleTitle({ ...plain, title: '', standardTitle: 'Staff Engineer' })).toBe(
    'Staff Engineer',
  );
  expect(roleTitle({ ...plain, title: ' ' })).toBe('Untitled role');
});

test('a role names its legal name or its employer, then its place and dates', () => {
  expect(roleDetail({ ...plain, legalName: 'Acme, Inc.', location: 'Remote' })).toBe(
    'Acme, Inc. | Remote | Jan 2020 – Present',
  );
  expect(roleDetail({ ...plain, legalName: ' ' })).toBe('Acme | Jan 2020 – Present');
  expect(roleDetail({ ...plain, start: '', end: '' })).toBe('Acme');
  expect(roleDetail({ ...plain, employer: ' ', legalName: 'Acme, Inc.', start: '' })).toBe(
    'Acme, Inc.',
  );
});

test('a legal name that holds the employer stands alone, and a parent that differs follows the employer', () => {
  expect(roleDetail({ ...plain, legalName: 'ACME, Inc.', start: '' })).toBe('ACME, Inc.');
  expect(
    roleDetail({ ...plain, employer: 'OpenSlate', legalName: 'DoubleVerify', start: '' }),
  ).toBe('OpenSlate (DoubleVerify)');
  expect(
    roleDetail({
      ...plain,
      employer: 'Synapse Group, Inc',
      legalName: 'Meredith Corp',
      location: 'Stamford, CT',
    }),
  ).toBe('Synapse Group, Inc (Meredith Corp) | Stamford, CT | Jan 2020 – Present');
});
