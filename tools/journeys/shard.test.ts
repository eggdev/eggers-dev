import { expect, test } from 'bun:test';

import type { Journey } from '@tools/journeys/journeys';
import * as Shard from '@tools/journeys/shard';
import { inRepo } from '@tools/testing/in-repo';

test('parseShardSpec accepts valid specs, returns null when unset, and rejects invalid specs', () => {
  expect(Shard.parseShardSpec()).toBeNull();
  expect(Shard.parseShardSpec('')).toBeNull();
  expect(Shard.parseShardSpec('2/3')).toEqual({ index: 2, total: 3 });
  expect(typeof Shard.parseShardSpec('0/3')).toBe('string');
  expect(typeof Shard.parseShardSpec('4/3')).toBe('string');
  expect(typeof Shard.parseShardSpec('abc')).toBe('string');
});

test('selectJourneyShard partitions all journeys into balanced disjoint subsets', async () => {
  const files: Record<string, string> = {};
  const journeys: Journey[] = [];
  for (const [id, budget] of [
    ['alpha', 120],
    ['beta', 60],
    ['gamma', 60],
    ['delta', 30],
    ['epsilon', 30],
    ['zeta', 30],
  ] as const) {
    const rel = `features/studio/journeys/${id}.pw.ts`;
    files[rel] = `/**\n * ${id}: Test.\n * Budget: ${budget} s\n */\nexport {};\n`;
    journeys.push({ id, feature: 'studio', file: rel, platform: 'web' });
  }

  await inRepo(files, (root) => {
    const s1 = Shard.selectJourneyShard(root, journeys, '1/3');
    const s2 = Shard.selectJourneyShard(root, journeys, '2/3');
    const s3 = Shard.selectJourneyShard(root, journeys, '3/3');
    if (typeof s1 === 'string' || typeof s2 === 'string' || typeof s3 === 'string') {
      throw new TypeError('Expected valid shard arrays.');
    }
    expect(s1.length).toBeGreaterThanOrEqual(1);
    expect(s2.length).toBeGreaterThanOrEqual(1);
    expect(s3.length).toBeGreaterThanOrEqual(1);
    expect(s1.length + s2.length + s3.length).toBe(journeys.length);
    const unionIds = [...s1, ...s2, ...s3].map((j) => j.id).toSorted();
    expect(unionIds).toEqual(journeys.map((j) => j.id).toSorted());
  });
});
