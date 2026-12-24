import { expect, test } from 'bun:test';

import * as Pay from '@repo/jobs/contract/pay';

test('reads the top of a yearly USD range or amount', () => {
  expect(Pay.yearlyUsdTopOf('120,000–150,000 USD a year')).toBe(150_000);
  expect(Pay.yearlyUsdTopOf('120,000–150,000 USD')).toBe(150_000);
  expect(Pay.yearlyUsdTopOf('$120k–$150k')).toBe(150_000);
  expect(Pay.yearlyUsdTopOf('140,000 USD per year')).toBe(140_000);
  expect(Pay.yearlyUsdTopOf('140,000 US$ a year')).toBe(140_000);
});

test('reads yearly USD written with cents, currency before /yr, and parenthesized ranges', () => {
  expect(Pay.yearlyUsdTopOf('$150,000.00 - $180,000.00')).toBe(180_000);
  expect(Pay.yearlyUsdTopOf('$150,000.00 - $180,000.00 USD')).toBe(180_000);
  expect(Pay.yearlyUsdTopOf('$150,000 USD/yr')).toBe(150_000);
  expect(Pay.yearlyUsdTopOf('$150,000 USD/year')).toBe(150_000);
  expect(Pay.yearlyUsdTopOf('($120k–$150k)')).toBe(150_000);
});

test('rejects non-yearly periods behind a currency marker and non-USD dollars', () => {
  expect(Pay.yearlyUsdTopOf('10,000–12,000 USD a month')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('50–60 USD an hour')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('$120,000–$150,000 CAD')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('$120,000–$150,000 AUD')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('CA$120,000–CA$150,000 a year')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('A$120,000–A$150,000 a year')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('£120,000–£150,000 a year')).toBeUndefined();
});

test('reads no pay when it is not yearly USD', () => {
  expect(Pay.yearlyUsdTopOf('')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('70,000–90,000 EUR a year')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('€80K – €100K')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('50–60 USD an hour')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('12,000 USD a month')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('120,000')).toBeUndefined();
  expect(Pay.yearlyUsdTopOf('120,000 USD')).toBeUndefined();
});
