import { expect, test } from 'bun:test';

import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import * as Sources from '@repo/jobs/contract/sources';
import * as Catalog2 from '@repo/jobs/service/catalog';
import catalogText from '@repo/jobs/service/catalog.txt';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import { Effect } from 'effect';

test('the shipped catalog holds thousands of boards, includes every directory board without duplicates, within capacity', async () => {
  const boards = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* Catalog2.Catalog;
    }),
  );
  expect(boards.length).toBeGreaterThan(1000);
  expect(boards.length).toBeLessThanOrEqual(Sources.catalogCapacity);
  const byKey = new Map(boards.map((item) => [item.key, item]));
  expect(byKey.size).toBe(boards.length);
  const canonicalUrls = new Set(boards.map((item) => Boards.boardUrlOf(item.board).toLowerCase()));
  expect(canonicalUrls.size).toBe(boards.length);
  for (const entry of DirectoryBoards.getBundledDirectoryBoards()) {
    expect(byKey.has(entry.key)).toBe(true);
    expect(canonicalUrls.has(Boards.boardUrlOf(entry.board).toLowerCase())).toBe(true);
  }
  expect(
    byKey.get(
      BoardSummaries.boardSummaryKeyOf({ provider: 'lever', name: 'quantinuum', eu: true }),
    ),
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
