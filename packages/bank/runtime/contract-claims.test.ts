import { expect, test } from 'bun:test';

import { bankClient } from '@repo/bank/runtime/client';
import { proveClaims } from '@repo/sync/testing/claims';

test('each command of the bank contract keeps the claims that the contract makes', () => {
  // Each command has at least two checks: a valid input is taken, and each limit refuses.
  const report = proveClaims(bankClient);
  expect(report.checked.length).toBeGreaterThanOrEqual(bankClient.contract.commands.length * 2);
}, 30_000);
