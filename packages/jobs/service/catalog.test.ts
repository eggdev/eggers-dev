import { expect, test } from 'bun:test';

import { boardSummaryKeyOf } from '@repo/jobs/contract/board-summaries';
import { boardUrlOf } from '@repo/jobs/contract/boards';
import { catalogCapacity } from '@repo/jobs/contract/sources';
import { Catalog } from '@repo/jobs/service/catalog';
import catalogText from '@repo/jobs/service/catalog.txt';
import { bundledDirectoryBoards } from '@repo/jobs/service/directory-boards';
import { Effect } from 'effect';

test('the shipped catalog holds thousands of boards, includes every directory board without duplicates, within capacity', async () => {
  const boards = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* Catalog;
    }),
  );
  expect(boards.length).toBeGreaterThan(1000);
  expect(boards.length).toBeLessThanOrEqual(catalogCapacity);
  const byKey = new Map(boards.map((item) => [item.key, item]));
  expect(byKey.size).toBe(boards.length);
  const canonicalUrls = new Set(boards.map((item) => boardUrlOf(item.board).toLowerCase()));
  expect(canonicalUrls.size).toBe(boards.length);
  for (const entry of bundledDirectoryBoards) {
    expect(byKey.has(entry.key)).toBe(true);
    expect(canonicalUrls.has(boardUrlOf(entry.board).toLowerCase())).toBe(true);
  }
  expect(
    byKey.get(boardSummaryKeyOf({ provider: 'lever', name: 'quantinuum', eu: true })),
  ).toMatchObject({
    key: 'lever:eu:quantinuum',
    company: 'Quantinuum',
    board: { provider: 'lever', name: 'quantinuum', eu: true, postingId: '' },
  });
  expect(boards.some((item) => item.company === 'AbCellera')).toBe(true);
  expect(boards.some((item) => item.company === 'AllTrails')).toBe(true);
  expect(
    boards.every(
      (item) => item.company.trim() !== '' && (!item.board.eu || item.board.provider === 'lever'),
    ),
  ).toBe(true);
  expect(catalogText).toContain('# Source: ');
  expect(catalogText).toContain('# License: ');
});
