import { expect, test } from 'bun:test';

import { jobsClient } from '@repo/jobs/runtime/client';
import { proveClaims } from '@repo/sync/testing/claims';

test('each command of the jobs contract keeps the claims that the contract makes', () => {
  // Each command has at least two checks: a valid input is taken, and each limit refuses.
  const report = proveClaims(jobsClient);
  expect(report.checked.length).toBeGreaterThanOrEqual(jobsClient.contract.commands.length * 2);
}, 30_000);
