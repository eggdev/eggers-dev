import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/watching-screen';
import * as Preferences from '@repo/jobs/contract/preferences';

test('normalizes comma and newline separated preferences without erasing the first spelling', () => {
  expect(Screen.preferenceChange('places', ' New  York, new york\nOslo,, ')).toEqual({
    places: ['New York', 'Oslo'],
  });
});

test('bounds yearly pay and preserves a blank field for no requirement', () => {
  expect(Screen.preferenceChange('payFloor', '90000000')).toEqual({ payFloor: 10_000_000 });
  expect(Screen.preferenceChange('payFloor', '-1')).toEqual({ payFloor: 0 });
  expect(Screen.preferenceText('payFloor', Preferences.noPreferences)).toBe('');
});

test('edits individual fields without resubmitting a stale preferences snapshot', () => {
  expect(Screen.preferenceChange('careerDirection', '  Build distributed systems ')).toEqual({
    careerDirection: 'Build distributed systems',
  });
});
