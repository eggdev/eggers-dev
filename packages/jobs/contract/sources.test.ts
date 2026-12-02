import { expect, test } from 'bun:test';

import {
  blankSource,
  catalogCapacity,
  readsOn,
  sourceLimits,
  xResultsFor,
} from '@repo/jobs/contract/sources';

test('the X cap is one constant of 50 posts a day, and each run asks for a share X allows', () => {
  expect(sourceLimits.xReadsPerDay).toBe(50);
  const asked: Array<number> = [];
  let used = 0;
  for (let run = 0; run < 10; run += 1) {
    const results = xResultsFor(used);
    asked.push(results);
    used += results;
  }
  expect(asked).toEqual([12, 12, 12, 12, 0, 0, 0, 0, 0, 0]);
  expect(used).toBeLessThanOrEqual(50);
  // A run never asks for fewer than X's least, nor past the cap.
  expect(xResultsFor(41)).toBe(0);
  expect(xResultsFor(40)).toBe(10);
  expect(xResultsFor(60)).toBe(0);
});

test('the posts read count only on their own UTC day', () => {
  const source = { ...blankSource('x'), day: '2026-12-01', readsToday: 36 };
  expect(readsOn(source, new Date('2026-12-01T23:59:00Z'))).toBe(36);
  expect(readsOn(source, new Date('2026-12-02T00:00:00Z'))).toBe(0);
});

test('the catalog holds at most what 144 runs of 50 boards read in a day', () => {
  expect(catalogCapacity).toBe(7200);
});
