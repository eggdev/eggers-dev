import { expect, test } from 'bun:test';

import * as Catalog from '@repo/jobs/service/catalog';
import * as JobCatalogParts from '@tools/job-catalog-parts';

test('only the blocks of the index that may hold a board URL are fetched', () => {
  const lines = [
    'co,acme)/ 20261108\tcdx-00010.gz\t0\t100\t1',
    'co,lever,jobs)/aardvark 20261108\tcdx-00010.gz\t100\t100\t2',
    'co,lever,jobs)/zebra 20261108\tcdx-00010.gz\t200\t100\t3',
    'co,lexicon)/ 20261108\tcdx-00010.gz\t300\t100\t4',
    'io,greenhouse,api)/ 20261108\tcdx-00090.gz\t0\t100\t5',
    'io,greenhouse,boards)/a 20261108\tcdx-00090.gz\t100\t100\t6',
    'io,greenhouse,zzz)/ 20261108\tcdx-00090.gz\t200\t100\t7',
  ];
  // The block after co,lexicon may hold com,ashbyhq URLs, which sort before io.
  expect(JobCatalogParts.blocksAmong(lines).map((block) => block.offset)).toEqual([
    0, 100, 200, 300, 0, 100,
  ]);
  expect(JobCatalogParts.blocksAmong(['not a line'])).toEqual([]);
});

test('a URL of the index names a board, on a board host or an API host, and a path that is no board is left out', () => {
  expect(JobCatalogParts.candidateOf('https://job-boards.greenhouse.io/Fernwick/jobs/123')).toEqual(
    {
      provider: 'greenhouse',
      name: 'fernwick',
    },
  );
  expect(
    JobCatalogParts.candidateOf('https://boards-api.greenhouse.io/v1/boards/ottermile/jobs'),
  ).toEqual({
    provider: 'greenhouse',
    name: 'ottermile',
  });
  expect(JobCatalogParts.candidateOf('https://jobs.ashbyhq.com/Quillfeather/abc')).toEqual({
    provider: 'ashby',
    name: 'Quillfeather',
  });
  expect(
    JobCatalogParts.candidateOf('https://api.lever.co/v0/postings/brambleway?mode=json'),
  ).toEqual({
    provider: 'lever',
    name: 'brambleway',
  });
  expect(JobCatalogParts.candidateOf('https://jobs.eu.lever.co/mossgate')).toBeUndefined();
  expect(
    JobCatalogParts.candidateOf('https://boards.greenhouse.io/embed/job_board'),
  ).toBeUndefined();
  expect(JobCatalogParts.candidateOf('https://example.com/jobs')).toBeUndefined();
  expect(
    JobCatalogParts.urlOfCdxLine(
      'io,greenhouse,boards)/a 2026 {"url": "https://boards.greenhouse.io/a", "status": "200"}',
    ),
  ).toBe('https://boards.greenhouse.io/a');
  expect(JobCatalogParts.urlOfCdxLine('broken {')).toBeUndefined();
});

test('a check reads the smallest answer of each API, and its count and company name', () => {
  expect(JobCatalogParts.checkUrl({ provider: 'lever', name: 'brambleway' })).toBe(
    'https://api.lever.co/v0/postings/brambleway?mode=json&limit=1',
  );
  expect(
    JobCatalogParts.checkedOf(
      { provider: 'greenhouse', name: 'fernwick' },
      { jobs: [{ company_name: 'Fernwick Maps' }, {}] },
    ),
  ).toEqual({ postings: 2, company: 'Fernwick Maps' });
  expect(
    JobCatalogParts.checkedOf(
      { provider: 'ashby', name: 'quill-feather' },
      { jobs: [{ isListed: true }, { isListed: false }] },
    ),
  ).toEqual({ postings: 1, company: 'Quill Feather' });
  expect(JobCatalogParts.checkedOf({ provider: 'lever', name: 'brambleway' }, [{}])).toEqual({
    postings: 1,
    company: 'Brambleway',
  });
  expect(
    JobCatalogParts.checkedOf({ provider: 'lever', name: 'brambleway' }, { ok: false }),
  ).toBeUndefined();
  expect(JobCatalogParts.nameOfBoard('acme_labs.io')).toBe('Acme Labs Io');
});

test('the catalog keeps boards with postings, the most first, up to its capacity, and the file states its source and license', () => {
  const entries = JobCatalogParts.entriesOf(
    [
      {
        candidate: { provider: 'lever', name: 'empty' },
        result: { postings: 0, company: 'Empty' },
      },
      {
        candidate: { provider: 'lever', name: 'small' },
        result: { postings: 1, company: 'Small' },
      },
      { candidate: { provider: 'ashby', name: 'Big' }, result: { postings: 40, company: 'Big' } },
      {
        candidate: { provider: 'greenhouse', name: 'mid' },
        result: { postings: 5, company: 'Mid' },
      },
    ],
    2,
  );
  expect(entries).toEqual([
    ['ashby', 'Big', 'Big'],
    ['greenhouse', 'mid', 'Mid'],
  ]);
  const file = JobCatalogParts.catalogFileOf(['CC-MAIN-2026-47'], '2026-12-02', entries);
  expect(file).toContain(
    '# Source: the board URLs of the Common Crawl URL index (CC-MAIN-2026-47)',
  );
  expect(file).toContain(
    '# License: the Common Crawl index is used under the Common Crawl Terms of Use',
  );
  expect(Catalog.catalogOf(file).map((item) => item.key)).toEqual(['ashby:big', 'greenhouse:mid']);
});
