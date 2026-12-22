import { expect, test } from 'bun:test';

import * as CompanyMetadata from '@repo/jobs/contract/company-metadata';

test('sizeBandOf classifies verified employee counts and treats missing values as unknown', () => {
  expect(CompanyMetadata.sizeBandOf(45)).toBe('startup');
  expect(CompanyMetadata.sizeBandOf(250)).toBe('growth');
  expect(CompanyMetadata.sizeBandOf(1200)).toBe('midsize');
  expect(CompanyMetadata.sizeBandOf(8000)).toBe('enterprise');
  expect(CompanyMetadata.sizeBandOf(0)).toBe('unknown');
  expect(CompanyMetadata.sizeBandOf(null)).toBe('unknown');
  expect(CompanyMetadata.sizeBandOf()).toBe('unknown');
});

test('companyMetadataMapOf round-trips formatted metadata rows by lowercase domain', () => {
  const text = CompanyMetadata.companyMetadataTextOf(
    ['Test header'],
    [
      {
        domain: 'Stripe.COM',
        sizeBand: 'enterprise',
        employees: 8000,
        headquarters: 'South San Francisco',
        sector: 'Financial technology',
        source: 'wikidata',
        year: 2024,
      },
      {
        domain: 'acme.dev',
        sizeBand: 'unknown',
        employees: null,
        headquarters: 'New York',
        sector: '',
        source: '',
        year: null,
      },
    ],
  );
  const map = CompanyMetadata.companyMetadataMapOf(text);
  expect(map.get('stripe.com')).toEqual({
    domain: 'stripe.com',
    sizeBand: 'enterprise',
    employees: 8000,
    headquarters: 'South San Francisco',
    sector: 'Financial technology',
    source: 'wikidata',
    year: 2024,
  });
  expect(map.get('acme.dev')).toEqual({
    domain: 'acme.dev',
    sizeBand: 'unknown',
    employees: null,
    headquarters: 'New York',
    sector: '',
    source: '',
    year: null,
  });
});
