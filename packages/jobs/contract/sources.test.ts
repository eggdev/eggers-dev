import { expect, test } from 'bun:test';

import * as Sources from '@repo/jobs/contract/sources';

test('the X cap is one constant of 50 posts a day, and each run asks for a share X allows', () => {
  expect(Sources.sourceLimits.xReadsPerDay).toBe(50);
  const asked: number[] = [];
  let used = 0;
  for (let run = 0; run < 10; run += 1) {
    const results = Sources.xResultsFor(used);
    asked.push(results);
    used += results;
  }
  expect(asked).toEqual([12, 12, 12, 12, 0, 0, 0, 0, 0, 0]);
  expect(used).toBeLessThanOrEqual(50);
  // A run never asks for fewer than X's least, nor past the cap.
  expect(Sources.xResultsFor(41)).toBe(0);
  expect(Sources.xResultsFor(40)).toBe(10);
  expect(Sources.xResultsFor(60)).toBe(0);
});

test('the catalog holds at most what 144 runs of 50 boards read in a day', () => {
  expect(Sources.catalogCapacity).toBe(7200);
});

test('boardOfJob preserves EU Lever boards from URLs and posting keys', () => {
  expect(
    Sources.boardOfJob({
      url: 'https://jobs.eu.lever.co/quantinuum/q-1',
      postingKey: 'lever:quantinuum:q-1',
    }),
  ).toEqual({
    provider: 'lever',
    name: 'quantinuum',
    eu: true,
    postingId: '',
  });
  expect(
    Sources.boardOfJob({
      url: 'https://quantinuum.example/careers/q-1',
      postingKey: 'lever:eu:quantinuum:q-1',
    }),
  ).toEqual({
    provider: 'lever',
    name: 'quantinuum',
    eu: true,
    postingId: '',
  });
});
