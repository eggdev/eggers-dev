import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/applications-screen';

test('only marks an open application with a due date at or before now', () => {
  const followUpAt = '2027-01-18T12:00:00.000Z';
  const now = Date.parse(followUpAt);
  expect(Screen.isFollowUpDue({ stage: 'Interviewing', followUpAt }, now)).toBe(true);
  expect(Screen.isFollowUpDue({ stage: 'Applied', followUpAt }, now - 1)).toBe(false);
  expect(Screen.isFollowUpDue({ stage: 'Closed', followUpAt }, now)).toBe(false);
  expect(Screen.isFollowUpDue({ stage: 'Applied', followUpAt: '' }, now)).toBe(false);
});
