import { expect, test } from 'bun:test';

import * as Search from '@repo/profile/contract/search';

test('the fallback title is "Name · Headline", or the name alone', () => {
  expect(Search.fallbackTitle({ name: ' Robin Vale ', headline: 'Backend engineer' })).toBe(
    'Robin Vale · Backend engineer',
  );
  expect(Search.fallbackTitle({ name: 'Robin Vale', headline: '  ' })).toBe('Robin Vale');
});

test('the fallback description is the pitch on one line, else the headline, else empty', () => {
  expect(
    Search.fallbackDescription({ pitch: 'I make\npayments boring.', headline: 'Engineer' }),
  ).toBe('I make payments boring.');
  expect(Search.fallbackDescription({ pitch: ' ', headline: 'Engineer' })).toBe('Engineer');
  expect(Search.fallbackDescription({ pitch: '', headline: '' })).toBe('');
  expect(
    Search.fallbackDescription({ pitch: 'word '.repeat(60), headline: '' }).length,
  ).toBeLessThanOrEqual(155);
});
