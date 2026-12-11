import { expect, test } from 'bun:test';

import {
  companyMetadataMapOf,
  companyMetadataTextOf,
  sizeBandOf,
} from '@repo/jobs/contract/company-metadata';

test('sizeBandOf classifies verified employee counts and treats missing values as unknown', () => {
  expect(sizeBandOf(45)).toBe('startup');
  expect(sizeBandOf(250)).toBe('growth');
  expect(sizeBandOf(1200)).toBe('midsize');
  expect(sizeBandOf(8000)).toBe('enterprise');
  expect(sizeBandOf(0)).toBe('unknown');
  expect(sizeBandOf(null)).toBe('unknown');
  expect(sizeBandOf()).toBe('unknown');
});

test('companyMetadataMapOf round-trips formatted metadata rows by lowercase domain', () => {
  const text = companyMetadataTextOf(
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
  const map = companyMetadataMapOf(text);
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
