import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/job-screen';

test('keeps dates anchored to their selected calendar day', () => {
  expect(Screen.applicationDate('2028-02-29')).toBe('2028-02-29T00:00:00.000Z');
  expect(Screen.applicationDate('2026-02-29')).toBeNull();
  expect(Screen.applicationDate('2027-12-03T04:00:00Z')).toBeNull();
  expect(Screen.applicationDate('')).toBe('');
});
