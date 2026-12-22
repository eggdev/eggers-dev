import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/jobs-screen';

test('only requests a bounded page with search, stage and recommendation applied', () => {
  expect(Screen.jobQueryOf('applied', 'newest', '  maps  ', 'Apply', ['next'])).toEqual({
    limit: 25,
    cursor: 'next',
    q: 'maps',
    stage: 'Applied',
    recommendation: 'Apply',
    hasAlerts: undefined,
    sort: 'newest',
  });
});

test('keeps flagged jobs and unknown route values queryable', () => {
  expect(Screen.jobQueryOf('flagged', 'invalid', '', '', []).hasAlerts).toBe(true);
  expect(Screen.jobQueryOf('flagged', 'invalid', '', '', []).sort).toBe('fit');
  expect(Screen.jobQueryOf('offer', 'fit', '', '', []).stage).toBe('Offer');
  expect(Screen.isOpenFilter('closed')).toBe(false);
});

test('walks backwards using cursors and ignores a missing next cursor', () => {
  const next = Screen.moveCursor(['older'], 'more', true);
  expect(next).toEqual(['older', 'more']);
  expect(Screen.moveCursor(next, null, true)).toBe(next);
  expect(Screen.moveCursor(next, null, false)).toEqual(['older']);
});
