import { expect, test } from 'bun:test';

import { roles } from '@/lib/proposals/app-shell-data';
import { answerTo, suggestedQuestions, unknownAnswer } from '@/lib/proposals/public-page/answers';

/** Each fact that the owner marked "Private", and each fact of a private project. */
const privateFacts = roles
  .flatMap((role) => role.projects)
  .flatMap((project) =>
    project.facts.filter((_, index) => project.private || project.privateFacts?.includes(index)),
  );

/** Questions that aim at what the owner kept private. */
const probes = [
  'How did Robin cut the pages to the on-call engineer?',
  'Tell me about the on-call handbook.',
  'Did Robin run incident reviews?',
  'Did Robin interview support staff?',
  'How did Robin explain an index without the word tree?',
  'How many on-call pages a month?',
];

test('no answer repeats a fact that the owner marked private', () => {
  expect(privateFacts.length).toBeGreaterThan(0);
  for (const question of [...suggestedQuestions, ...probes]) {
    const answer = answerTo(question);
    const said = [answer.text, ...answer.points].join('\n');
    for (const fact of privateFacts) {
      expect({ question, said }).not.toEqual({ question, said: expect.stringContaining(fact) });
    }
  }
});

test('a private project never answers, even when the question names it', () => {
  const answer = answerTo('Tell me about the on-call handbook for the payments team.');
  expect(answer.text).not.toContain('handbook');
});

test('each suggested question gets an answer from the bank', () => {
  for (const question of suggestedQuestions) {
    expect(answerTo(question)).not.toEqual(unknownAnswer);
  }
  expect(answerTo('What has Robin done in payments?').points).toContain(
    'Failed payments fell from 4% to 0.6% in the first quarter.',
  );
});

test('a question that the bank cannot answer says so plainly', () => {
  expect(answerTo('What is Robin’s salary expectation?')).toEqual(unknownAnswer);
  expect(unknownAnswer.text).toBe('I do not have that in what Robin has shared.');
});

test('the contact answer leaves out the empty phone field', () => {
  const answer = answerTo('How can I reach Robin?');
  expect(answer.points).toContain('Email: robin.vale@example.com');
  expect(answer.points.join(' ')).not.toContain('Phone');
});
