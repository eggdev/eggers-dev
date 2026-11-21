import { expect, test } from 'bun:test';

import { profileClient } from '@repo/profile/runtime/client';
import { proveClaims } from '@repo/sync/testing/claims';

test('each command of the profile contract keeps the claims that the contract makes', () => {
  // Each command has at least two checks: a valid input is taken, and each limit refuses.
  const report = proveClaims(profileClient);
  expect(report.checked.length).toBeGreaterThanOrEqual(profileClient.contract.commands.length * 2);
});
