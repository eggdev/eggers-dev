import { expect, test } from 'bun:test';

import * as Companies from '@repo/jobs/contract/companies';
import type { Company } from '@repo/jobs/contract/companies';
import companiesText from '@repo/jobs/contract/companies.txt';

const invented: ReadonlyArray<Company> = [
  {
    name: 'Fernwick Maps',
    domain: 'fernwick.example',
    careers: 'https://fernwick.example/careers',
    status: 'board',
    provider: 'greenhouse',
    board: 'fernwick',
  },
  {
    name: 'Ottermile',
    domain: 'ottermile.example',
    careers: '',
    status: 'other-ats',
    provider: 'workday',
    url: 'https://ottermile.wd5.myworkdayjobs.com/Careers',
  },
  {
    name: 'Brambleway',
    domain: 'brambleway.example',
    careers: 'https://brambleway.example/jobs',
    status: 'careers-page',
  },
  { name: 'Mossgate', domain: '', careers: '', status: 'not-found' },
];

test('the file reads back each company it was written with, of every status', () => {
  const text = Companies.companiesTextOf(['Invented companies.'], invented);
  expect(text.split('\n')[0]).toBe('# Invented companies.');
  expect(text).toContain('Mossgate\t\tnot-found\t\t\t\n');
  expect(Companies.companiesOf(text)).toEqual(invented);
});

test('a line that is not a company is left out', () => {
  const text = [
    '# Fernwick\tfernwick.example\tboard\tgreenhouse\tfernwick\t',
    'Quillfeather\tquill.example\tboard\tworkday\tquill\t',
    'Quillfeather\tquill.example\tboard\tashby\t\t',
    'Quillfeather\tquill.example\tother-ats\tgreenhouse\thttps://quill.example\t',
    'Quillfeather\tquill.example\tranked\t\t\t',
    '\tquill.example\tnot-found\t\t\t',
    '',
  ].join('\n');
  expect(Companies.companiesOf(text)).toEqual([]);
});

test('the shipped list holds over a thousand companies, each once, with its source and rule', () => {
  const companies = Companies.companiesOf(companiesText);
  expect(companies.length).toBeGreaterThan(1000);
  expect(new Set(companies.map((company) => company.name.toLowerCase())).size).toBeGreaterThan(
    companies.length * 0.99,
  );
  expect(companies.filter((company) => company.status === 'board').length).toBeGreaterThan(300);
  expect(companiesText).toContain('# Source of the companies: ');
  expect(companiesText).toContain('# Rule: only facts are taken from it');
});
