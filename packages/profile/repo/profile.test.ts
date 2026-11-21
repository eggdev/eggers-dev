import { expect, test } from 'bun:test';

import { toRecord, toRow } from '@repo/profile/repo/profile';

const record = {
  id: 'profile',
  name: 'Robin Vale',
  headline: 'Backend engineer',
  pitch: 'I make payments boring.',
  voice: 'Short sentences.',
  email: 'robin.vale@example.com',
  phone: '',
  place: 'Lisbon',
  links: [{ label: 'Site', url: 'https://example.com/robin' }],
  updatedAt: '2026-10-28T12:30:00.000Z',
};

test('a profile record becomes a row and comes back the same', () => {
  expect(toRecord(toRow(record, 'org-a'))).toEqual(record);
});
