import { expect, test } from 'bun:test';

import * as FitChecks from '@repo/jobs/contract/fit-checks';
import type { FitQualification } from '@repo/jobs/contract/fit-checks';
import * as Qualifications from '@repo/jobs/service/qualifications';
import type { QualificationCheck } from '@repo/jobs/service/qualifications';

const posting = [
  'About the role',
  'You run the queues behind our maps.',
  'Requirements:',
  '- 5+ years of backend experience',
  '- Experience running queues in production',
  'Nice to have',
  '- Experience with Go',
  '- Bonus points if you have written on-call guides',
  'Benefits',
  '- Four weeks off',
  'Kafka knowledge is a plus.',
].join('\n');

test("a posting's headings split its required and preferred lines, and an inline cue counts", () => {
  expect(Qualifications.postingSectionsOf(posting)).toEqual({
    required: ['5+ years of backend experience', 'Experience running queues in production'],
    preferred: [
      'Experience with Go',
      'Bonus points if you have written on-call guides',
      'Kafka knowledge is a plus.',
    ],
    duties: [],
  });
  // A heading with a curly apostrophe, as a board's HTML writes it, counts too.
  expect(
    Qualifications.postingSectionsOf(
      'What you’ll bring\n- Go in production\nAbout the team\n- Ten people',
    ),
  ).toEqual({
    required: ['Go in production'],
    preferred: [],
    duties: [],
  });
  expect(Qualifications.postingSectionsOf('We build maps. You will love it here.')).toEqual({
    required: [],
    preferred: [],
    duties: [],
  });
});

test("a posting's responsibilities are its duties, and an intro under the role stays out", () => {
  const sections = Qualifications.postingSectionsOf(
    [
      'About the role',
      'You run the queues behind our maps.',
      'What you’ll do:',
      '- Run the payments queue in production',
      '- Write the on-call guide',
      'Requirements',
      '- 5+ years of backend experience',
      'Responsibilities',
      '- Mentor two engineers',
      'Benefits',
      '- Four weeks off',
    ].join('\n'),
  );
  expect(sections).toEqual({
    required: ['5+ years of backend experience'],
    preferred: [],
    duties: [
      'Run the payments queue in production',
      'Write the on-call guide',
      'Mentor two engineers',
    ],
  });
  expect(Qualifications.sectionLinesOf(sections)).toContain('- Duty: Write the on-call guide');
  expect(
    Qualifications.postingSectionsOf('In this role, you will:\n- Own the maps API').duties,
  ).toEqual(['Own the maps API']);
});

test("the posting's heading wins over the model's kind, and a line under none keeps it", () => {
  const sections = Qualifications.postingSectionsOf(posting);
  expect(Qualifications.kindOf('Experience with Go', 'required', sections)).toBe('preferred');
  expect(Qualifications.kindOf('Running queues in production', 'preferred', sections)).toBe(
    'required',
  );
  expect(Qualifications.kindOf('A degree in mathematics', 'preferred', sections)).toBe('preferred');
});

const facts = new Map([
  ['F1', 'f-queue'],
  ['F2', 'f-guide'],
]);
const check: QualificationCheck = {
  sections: Qualifications.postingSectionsOf(posting),
  factIdsOf: (shorts) => [...new Set(shorts.flatMap((short) => facts.get(short) ?? []))],
  namesUnconfirmed: (text) => /\bGo\b/u.test(text),
  numbersInPosting: (text) =>
    [...text.matchAll(/\d+/gu)].every((match) => posting.includes(match[0])),
  fitted: (text) => text.trim(),
};

test('a found qualification cites a real fact; without one, or naming an unconfirmed technology, it is unclear', () => {
  const kept = Qualifications.checkedQualifications(
    [
      { text: 'Experience with Go', kind: 'required', status: 'found', facts: ['F1'] },
      { text: 'Running queues in production', kind: 'required', status: 'found', facts: ['F1'] },
      { text: '5+ years of backend experience', kind: 'required', status: 'found', facts: ['F99'] },
      { text: 'Written on-call guides', kind: 'preferred', status: 'missing', facts: ['F2'] },
      { text: '12 years of Rust', kind: 'required', status: 'missing', facts: [] },
      { text: 'Running queues in production', kind: 'required', status: 'found', facts: ['F1'] },
    ],
    check,
  );
  expect(kept).toEqual([
    {
      kind: 'required',
      text: 'Running queues in production',
      status: 'found',
      factIds: ['f-queue'],
    },
    { kind: 'required', text: '5+ years of backend experience', status: 'unclear', factIds: [] },
    { kind: 'preferred', text: 'Experience with Go', status: 'unclear', factIds: ['f-queue'] },
    { kind: 'preferred', text: 'Written on-call guides', status: 'missing', factIds: [] },
  ]);
  // A number that the posting does not hold drops the qualification; a repeat is kept once.
  expect(kept.some((item) => item.text.includes('12'))).toBe(false);
});

test('a duty keeps the rules of a qualification, and one that restates a kept qualification is dropped', () => {
  const qualifications = Qualifications.checkedQualifications(
    [{ text: 'Running queues in production', kind: 'required', status: 'found', facts: ['F1'] }],
    check,
  );
  expect(
    Qualifications.checkedDuties(
      [
        { text: 'Run the payments queue', status: 'found', facts: ['F1'] },
        { text: 'Write on-call guides in Go', status: 'found', facts: ['F2'] },
        { text: 'Lead 40 engineers', status: 'missing', facts: [] },
        { text: 'Own the incident process', status: 'missing', facts: ['F2'] },
        { text: 'Mentor others', status: 'found', facts: ['F99'] },
        { text: 'Running queues in production', status: 'found', facts: ['F1'] },
      ],
      check,
      qualifications,
    ),
  ).toEqual([
    { text: 'Run the payments queue', status: 'found', factIds: ['f-queue'] },
    { text: 'Write on-call guides in Go', status: 'unclear', factIds: ['f-guide'] },
    { text: 'Own the incident process', status: 'missing', factIds: [] },
    { text: 'Mentor others', status: 'unclear', factIds: [] },
  ]);
});

let serial = 0;
const q = (
  kind: FitQualification['kind'],
  status: FitQualification['status'],
): FitQualification => ({
  kind,
  text: `${kind} ${status} ${(serial += 1)}`,
  status,
  factIds: status === 'found' ? ['f1'] : [],
});

test('the grade follows HiredScore: A, B, C and D by the required and preferred ones found', () => {
  expect(FitChecks.gradeOf([])).toBe('');
  expect(
    FitChecks.gradeOf([
      q('required', 'found'),
      q('preferred', 'found'),
      q('preferred', 'unclear'),
      q('preferred', 'found'),
    ]),
  ).toBe('A');
  expect(FitChecks.gradeOf([q('required', 'found')])).toBe('A');
  expect(FitChecks.gradeOf([q('required', 'found'), q('preferred', 'missing')])).toBe('B');
  expect(
    FitChecks.gradeOf([q('required', 'found'), q('required', 'found'), q('required', 'unclear')]),
  ).toBe('C');
  expect(FitChecks.gradeOf([q('required', 'found'), q('required', 'missing')])).toBe('D');
});

test('a missing required qualification caps the score; a missing preferred or an unclear one does not', () => {
  expect(
    Qualifications.scoreCapOf([
      q('required', 'found'),
      q('preferred', 'missing'),
      q('required', 'unclear'),
    ]),
  ).toBe(10);
  expect(
    Qualifications.scoreCapOf([
      q('required', 'found'),
      q('required', 'found'),
      q('required', 'missing'),
    ]),
  ).toBe(6);
  expect(
    Qualifications.scoreCapOf([
      q('required', 'found'),
      q('required', 'missing'),
      q('required', 'missing'),
    ]),
  ).toBe(4);
});
