import { expect, test } from 'bun:test';

import { citedLine, groundedLine } from '@repo/jobs/contract/resume-grounding';
import type { Extract } from '@repo/jobs/contract/resume-grounding';

/** Whether `text` may be a line quoting `fact` under `extract`. */
const quotes = (fact: string, text: string, extract: Extract) =>
  citedLine({ part: 'Action', text, factIds: ['f'] }, new Map([['f', fact]]), extract) !== null;

/** Passages that flip the meaning of their fact. Neither the model nor the owner may store them. */
const flips = [
  ['Did not lead the migration to Kubernetes.', 'lead the migration to Kubernetes.'],
  ['Never managed more than 3 people.', 'managed more than 3 people.'],
  ['Reported to the CTO at Acme Corp.', 'CTO at Acme Corp.'],
  ['Worked as a non-technical lead.', 'technical lead.'],
  ['Tried and failed to grow revenue by 200 percent.', 'grow revenue by 200 percent.'],
] as const;

test('a passage that drops the start of its sentence and flips its meaning is refused', () => {
  for (const [fact, text] of flips) {
    expect(quotes(fact, text, 'sentences')).toBe(false);
    expect(quotes(fact, text, 'prefix')).toBe(false);
  }
});

test('the model quotes whole sentences: from a sentence start to a sentence end', () => {
  const fact = 'Led the payments team. Cut the backlog by 40 percent! It took a quarter.';
  expect(quotes(fact, 'Led the payments team.', 'sentences')).toBe(true);
  expect(quotes(fact, 'Cut the backlog by 40 percent! It took a quarter.', 'sentences')).toBe(true);
  expect(quotes(fact, 'Cut the backlog', 'sentences')).toBe(false);
  expect(quotes(fact, 'the backlog by 40 percent!', 'sentences')).toBe(false);
  expect(quotes('Led a team of 8', 'Led a team of 8', 'sentences')).toBe(true);
});

test('the owner may shorten a line at a word end, from a sentence start', () => {
  const fact = 'Tried and failed to grow revenue by 200 percent.';
  expect(quotes(fact, 'Tried and failed', 'prefix')).toBe(true);
  expect(quotes(fact, 'Tried and fail', 'prefix')).toBe(false);
});

test('numbers stay whole, with their sign, range, ratio and bound', () => {
  const cases = [
    ['Shipped to 1/3 of the 30 teams.', 'Shipped to 1/3 of the 30', '3 of the 30'],
    ['Growth was 10–20% a year.', 'Growth was 10–20%', '20% a year.'],
    ['The change was −10 percent.', 'The change was −10 percent.', '10 percent.'],
    ['Served 1 999 users.', 'Served 1 999 users.', '999 users.'],
    ['Kept errors <5% all year.', 'Kept errors <5%', '5% all year.'],
    ['Took 0.5 seconds.', 'Took 0.5 seconds.', '5 seconds.'],
  ] as const;
  for (const [fact, whole, cut] of cases) {
    expect(quotes(fact, whole, 'prefix')).toBe(true);
    expect(quotes(fact, cut, 'prefix')).toBe(false);
    expect(quotes(fact, cut, 'sentences')).toBe(false);
  }
  expect(quotes('Served 1 999 users.', 'Served 1', 'prefix')).toBe(false);
  expect(quotes('Growth was 10–20% a year.', 'Growth was 10', 'prefix')).toBe(false);
  expect(quotes('Grew by 40% in May.', 'Grew by 40', 'prefix')).toBe(false);
  expect(quotes('Led a team of 1999 people.', 'Led a team of 199', 'prefix')).toBe(false);
});

test('whitespace and curly quotes match on both sides, and the stored text is normalized', () => {
  const facts = new Map([['f', 'Wrote the “on-call”\nguide that   new engineers use.']]);
  expect(
    citedLine(
      { part: 'Action', text: 'Wrote the "on-call" guide that new engineers use.', factIds: ['f'] },
      facts,
      'sentences',
    )?.text,
  ).toBe('Wrote the "on-call" guide that new engineers use.');
});

test('a line keeps only the cited facts that hold it, once each, and needs every fact in the bank', () => {
  const facts = new Map([
    ['a', 'Led incident reviews.'],
    ['b', 'Wrote the on-call guide.'],
  ]);
  const line = { part: 'Action', text: 'Led incident reviews.', factIds: ['a', 'b', 'a'] } as const;
  expect(citedLine(line, facts, 'sentences')?.factIds).toEqual(['a']);
  expect(citedLine({ ...line, factIds: ['a', 'missing'] }, facts, 'sentences')).toBeNull();
  expect(citedLine({ ...line, factIds: ['b'] }, facts, 'sentences')).toBeNull();
  expect(groundedLine({ ...line, factIds: ['a'] }, facts)).toBe(true);
  expect(groundedLine(line, facts)).toBe(false);
  expect(groundedLine({ ...line, factIds: [] }, facts)).toBe(false);
});
