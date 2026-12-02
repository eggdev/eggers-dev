import { expect, test } from 'bun:test';

import { catalogCapacity } from '@repo/jobs/contract/sources';
import { Catalog } from '@repo/jobs/service/catalog';
import catalogText from '@repo/jobs/service/catalog.txt';
import { Effect } from 'effect';

test('the shipped catalog holds thousands of boards, within what a day reads, each once, with its source and license', async () => {
  const boards = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* Catalog;
    }),
  );
  expect(boards.length).toBeGreaterThan(1000);
  expect(boards.length).toBeLessThanOrEqual(catalogCapacity);
  expect(new Set(boards.map((item) => item.key)).size).toBe(boards.length);
  expect(boards.every((item) => item.company.trim() !== '' && !item.board.eu)).toBe(true);
  expect(catalogText).toContain('# Source: ');
  expect(catalogText).toContain('# License: ');
});
