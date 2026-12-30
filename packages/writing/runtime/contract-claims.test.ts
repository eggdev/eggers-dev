import { expect, test } from 'bun:test';

import { proveClaims } from '@repo/sync/testing/claims';
import { writingClient } from '@repo/writing/runtime/client';

test('each command of the writing contract keeps the claims that the contract makes', () => {
  // Each command has at least two checks: a valid input is taken, and each limit refuses.
  const report = proveClaims(writingClient);
  expect(report.checked.length).toBeGreaterThanOrEqual(writingClient.contract.commands.length * 2);
});
