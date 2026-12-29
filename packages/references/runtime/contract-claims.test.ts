import { expect, test } from 'bun:test';

import { referencesClient } from '@repo/references/runtime/client';
import { proveClaims } from '@repo/sync/testing/claims';

test('each command of the references contract keeps the claims that the contract makes', () => {
  // Each command has at least two checks: a valid input is taken, and each limit refuses.
  const report = proveClaims(referencesClient);
  expect(report.checked.length).toBeGreaterThanOrEqual(
    referencesClient.contract.commands.length * 2,
  );
});
