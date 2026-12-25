import { expect, test } from 'bun:test';

import * as Journey from '@repo/journeys/testing/journey';

test('closeBounded returns when the close resolves', async () => {
  await expect(Journey.closeBounded(Promise.resolve(), 50)).resolves.toBeUndefined();
});

test('closeBounded swallows a rejected close instead of masking the steps', async () => {
  await expect(
    Journey.closeBounded(Promise.reject(new Error('context already closed')), 50),
  ).resolves.toBeUndefined();
});

/** A close that resolves only when the test releases it. */
function stuckClose(): { promise: Promise<void>; release: () => void } {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

test('closeBounded abandons a close that never resolves', async () => {
  const stuck = stuckClose();
  const start = performance.now();
  await Journey.closeBounded(stuck.promise, 25);
  expect(performance.now() - start).toBeLessThan(1000);
  stuck.release();
});
