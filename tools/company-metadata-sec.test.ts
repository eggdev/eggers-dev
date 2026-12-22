import { expect, test } from 'bun:test';

import * as CompanyMetadataSec from '@tools/company-metadata-sec';

test('resolveHeadcount discards conflicting branch or same-year Wikidata headcounts and prefers SEC EDGAR', () => {
  expect(
    CompanyMetadataSec.resolveHeadcount([
      { employees: 1, year: 2021, source: 'wikidata' },
      { employees: 6, year: 2024, source: 'wikidata' },
      { employees: 10_000, year: 2022, source: 'wikidata' },
    ]),
  ).toEqual({ employees: null, year: null, source: '' });

  expect(
    CompanyMetadataSec.resolveHeadcount([
      { employees: 2000, year: 2023, source: 'wikidata' },
      { employees: 184, year: 2025, source: 'wikidata' },
    ]),
  ).toEqual({ employees: null, year: null, source: '' });

  expect(
    CompanyMetadataSec.resolveHeadcount([
      { employees: 1200, year: 2024, source: 'wikidata' },
      { employees: 1500, year: 2024, preferred: true, source: 'wikidata' },
      { employees: 3, year: 2024, source: 'wikidata' },
    ]),
  ).toEqual({ employees: 1500, year: 2024, source: 'wikidata' });

  expect(
    CompanyMetadataSec.resolveHeadcount([
      { employees: 300, year: 2024, source: 'wikidata' },
      { employees: 9400, year: 2024, source: 'sec-edgar' },
    ]),
  ).toEqual({ employees: 9400, year: 2024, source: 'sec-edgar' });
});
