import { expect, test } from 'bun:test';

import { boardUrlOf } from '@repo/jobs/contract/boards';
import { companiesOf } from '@repo/jobs/contract/companies';
import companiesText from '@repo/jobs/contract/companies.txt';
import { catalogCapacity } from '@repo/jobs/contract/sources';
import { Catalog } from '@repo/jobs/service/catalog';
import catalogText from '@repo/jobs/service/catalog.txt';
import { Effect } from 'effect';

test('the shipped catalog holds thousands of boards, includes every directory board without duplicates, within capacity', async () => {
  const boards = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* Catalog;
    }),
  );
  expect(boards.length).toBeGreaterThan(1000);
  expect(boards.length).toBeLessThanOrEqual(catalogCapacity);
  expect(new Set(boards.map((item) => item.key)).size).toBe(boards.length);
  const canonicalUrls = new Set(boards.map((item) => boardUrlOf(item.board).toLowerCase()));
  expect(canonicalUrls.size).toBe(boards.length);
  const directoryBoards = companiesOf(companiesText).filter(
    (company) => company.status === 'board',
  );
  for (const company of directoryBoards) {
    const url = boardUrlOf({
      provider: company.provider,
      name: company.board,
      eu: false,
      postingId: '',
    }).toLowerCase();
    expect(canonicalUrls.has(url)).toBe(true);
  }
  expect(boards.some((item) => item.company === 'AbCellera')).toBe(true);
  expect(boards.some((item) => item.company === 'AllTrails')).toBe(true);
  expect(boards.every((item) => item.company.trim() !== '' && !item.board.eu)).toBe(true);
  expect(catalogText).toContain('# Source: ');
  expect(catalogText).toContain('# License: ');
});
