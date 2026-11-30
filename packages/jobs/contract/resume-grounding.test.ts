import { expect, test } from 'bun:test';

import { groundedLine } from '@repo/jobs/contract/resume-grounding';

test('extracts cannot manufacture numbers by cutting inside a date or number', () => {
  const facts = new Map([['f1', 'Led a team of 1999 people.']]);
  expect(groundedLine({ part: 'Action', text: '99', factIds: ['f1'] }, facts)).toBe(false);
  expect(groundedLine({ part: 'Action', text: '1999 people.', factIds: ['f1'] }, facts)).toBe(true);
  expect(groundedLine({ part: 'Action', text: 'CEO', factIds: ['f1'] }, facts)).toBe(false);
  expect(
    groundedLine({ part: 'Action', text: 'Led a team', factIds: ['f1', 'missing'] }, facts),
  ).toBe(false);
});

test('extracts preserve decimal values and negative signs', () => {
  const facts = new Map([['f1', 'The change was -10 percent and 0.5 seconds.']]);
  expect(groundedLine({ part: 'Result', text: '10 percent', factIds: ['f1'] }, facts)).toBe(false);
  expect(groundedLine({ part: 'Result', text: '5 seconds.', factIds: ['f1'] }, facts)).toBe(false);
  expect(groundedLine({ part: 'Result', text: '0.5 seconds.', factIds: ['f1'] }, facts)).toBe(true);
});
