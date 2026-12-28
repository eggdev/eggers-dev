import { expect, test } from 'bun:test';

import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import * as Companies from '@repo/jobs/contract/companies';
import companiesText from '@repo/jobs/contract/companies.txt';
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

test('bundled Workday directory URLs flow into the daily catalog in cursor order', async () => {
  const { catalog, directory } = await Effect.runPromise(
    Effect.gen(function* () {
      return {
        catalog: yield* Catalog2.Catalog,
        directory: yield* DirectoryBoards.DirectoryBoards,
      };
    }),
  );
  const directoryWorkday = directory.filter((item) => item.board.provider === 'workday');
  const catalogWorkday = catalog.filter((item) => item.board.provider === 'workday');
  const keys = catalogWorkday.map((item) => item.key);
  const parsedKeys = new Set<string>();
  for (const company of Companies.companiesOf(companiesText)) {
    if (company.status === 'other-ats' && company.provider === 'workday') {
      const board = Boards.boardOf(company.url);
      if (board?.provider !== 'workday') {
        throw new Error(`Invalid Workday board URL for ${company.name}: ${company.url}`);
      }
      parsedKeys.add(BoardSummaries.boardSummaryKeyOf(board));
    }
  }
  expect(keys).toEqual([...parsedKeys].toSorted());
  expect(catalogWorkday).toEqual(
    directoryWorkday.map(({ key, board, company }) => ({
      key,
      board,
      company,
    })),
  );
  expect(directoryWorkday.find((item) => item.domain === 'capitalone.com')).toMatchObject({
    key: 'workday:capitalone.wd12.capital_one',
    board: { provider: 'workday', name: 'capitalone.wd12.Capital_One', postingId: '' },
    company: 'Capital One',
  });
});
