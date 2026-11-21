import { expect, test } from 'bun:test';

import { fallbackDescription, fallbackTitle } from '@repo/profile/contract/search';

test('the fallback title is "Name · Headline", or the name alone', () => {
  expect(fallbackTitle({ name: ' Robin Vale ', headline: 'Backend engineer' })).toBe(
    'Robin Vale · Backend engineer',
  );
  expect(fallbackTitle({ name: 'Robin Vale', headline: '  ' })).toBe('Robin Vale');
});

test('the fallback description is the pitch on one line, else the headline, else empty', () => {
  expect(fallbackDescription({ pitch: 'I make\npayments boring.', headline: 'Engineer' })).toBe(
    'I make payments boring.',
  );
  expect(fallbackDescription({ pitch: ' ', headline: 'Engineer' })).toBe('Engineer');
  expect(fallbackDescription({ pitch: '', headline: '' })).toBe('');
  expect(
    fallbackDescription({ pitch: 'word '.repeat(60), headline: '' }).length,
  ).toBeLessThanOrEqual(155);
});
