import { expect, test } from 'bun:test';

import * as Grounding from '@repo/bank/contract/grounding';

const result = 'The wait for a test went from 40 minutes to 6 after the cache shipped.';
const sources = [
  'Build cache',
  'The monorepo tests were slow, so engineers waited on CI all day.',
  'We moved the test runner to a shared remote cache on Bazel.',
  result,
  'I learned to measure before I optimize.',
  '5 engineers',
  'Cut the wait for a test from 40 minutes to 6.',
];

test('a rewording that reorders the words and uses a plain verb passes', () => {
  expect(
    Grounding.groundingProblems(
      'Cut the wait for a test from 40 minutes to 6 with a shared remote cache.',
      sources,
      result,
    ),
  ).toEqual([]);
  expect(
    Grounding.isGrounded(
      'Shipped a shared remote cache that cut the wait for a test from 40 minutes to 6.',
      sources,
      result,
    ),
  ).toBe(true);
});

test('a rewording that adds a number is refused, also as a word or with a thousands comma', () => {
  expect(
    Grounding.groundingProblems('Cut the wait for a test from 40 minutes to 7.', sources, result),
  ).toEqual(['It adds the number 7.']);
  expect(Grounding.groundingProblems('Cut the wait for a test by 85%.', sources, result)).toContain(
    'It adds the number 85.',
  );
  expect(Grounding.groundingProblems('Halved the wait for a test.', sources, result)).toContain(
    'It adds "halved", a quantity or a date.',
  );
  expect(
    Grounding.isGrounded(
      'Served 1,200 engineers.',
      ['It served 1200 engineers.'],
      'It served 1200 engineers.',
    ),
  ).toBe(true);
});

test('a rewording that adds a date, a title, an employer or a technology is refused', () => {
  expect(
    Grounding.groundingProblems(
      'In March, cut the wait for a test from 40 minutes to 6.',
      sources,
      result,
    ),
  ).toContain('It adds "march", a quantity or a date.');
  expect(
    Grounding.groundingProblems(
      'Led the cache work that cut the wait from 40 minutes to 6.',
      sources,
      result,
    ),
  ).toContain('It adds "led", a title or a lead.');
  expect(
    Grounding.groundingProblems(
      'At Brambleworks, cut the wait from 40 minutes to 6.',
      sources,
      result,
    ),
  ).toContain('It adds the name "brambleworks".');
  expect(
    Grounding.groundingProblems(
      'Cut the wait from 40 minutes to 6 with a Redis cache.',
      sources,
      result,
    ),
  ).toContain('It adds the technology Redis.');
  expect(
    Grounding.isGrounded(
      'Cut the wait from 40 minutes to 6 with a remote cache on Bazel.',
      sources,
      result,
    ),
  ).toBe(true);
});

test('a word that no source holds is refused, even a plain one, since the check reads words and not meaning', () => {
  expect(
    Grounding.groundingProblems('The wait fell from 40 minutes to 6.', sources, result),
  ).toEqual(['It adds the word "fell".']);
});

test('a rewording that adds a claim word, puts "I" for "we", drops a "not" or drops shared credit is refused', () => {
  expect(
    Grounding.groundingProblems(
      'Significantly cut the wait from 40 minutes to 6.',
      sources,
      result,
    ),
  ).toContain('It adds the word "significantly".');
  const action = 'We moved the test runner to a shared remote cache on Bazel.';
  expect(
    Grounding.groundingProblems(
      'I moved the test runner to a shared remote cache on Bazel.',
      sources,
      action,
    ),
  ).toContain('It puts "I" where the text does not.');
  const negative = 'The cache did not fix flaky tests.';
  expect(
    Grounding.groundingProblems('The cache fixed flaky tests.', [negative], negative),
  ).toContain('It drops a "not".');
  const shared = 'Helped the team move tests to a remote cache.';
  expect(Grounding.groundingProblems('Moved tests to a remote cache.', [shared], shared)).toContain(
    'It drops the shared credit, such as "helped".',
  );
});

test('an empty rewording is refused', () => {
  expect(Grounding.groundingProblems('  ', sources, result)).toEqual(['It is empty.']);
});
