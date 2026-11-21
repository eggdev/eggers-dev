import { expect, test } from 'bun:test';

import { roles } from '@/lib/proposals/app-shell-data';
import { answerTo, unknownAnswer } from '@/lib/proposals/public-page/answers';
import {
  loadPublicPage,
  publicPageOf,
  readProfile,
} from '@/lib/proposals/public-page/public-profile';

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

const page = await loadPublicPage();

test('the loader returns no fact that the owner marked private', () => {
  expect(privateFacts.length).toBeGreaterThan(0);
  const sent = JSON.stringify(page);
  for (const fact of privateFacts) {
    expect(sent).not.toContain(fact);
  }
  expect(sent).not.toContain('handbook');
});

test('the loader leaves out each contact field that is empty', async () => {
  expect(page.contact).toEqual({
    email: 'robin.vale@example.com',
    place: 'Lisbon, open to remote work in Europe',
    links: ['example.com/robin', 'code.example.com/rvale'],
  });
  const owner = await readProfile();
  const bare = publicPageOf({ ...owner, fields: { ...owner.fields, Email: ' ', Links: '' } });
  expect(bare.contact).toEqual({ place: 'Lisbon, open to remote work in Europe' });
});

test('no answer repeats a fact that the owner marked private', () => {
  for (const question of [...page.questions, ...probes]) {
    const answer = answerTo(question, page);
    const said = [answer.text, ...answer.points].join('\n');
    for (const fact of privateFacts) {
      expect({ question, said }).not.toEqual({ question, said: expect.stringContaining(fact) });
    }
  }
});

test('a private project never answers, even when the question names it', () => {
  const answer = answerTo('Tell me about the on-call handbook for the payments team.', page);
  expect(answer.text).not.toContain('handbook');
});

test('each suggested question gets an answer from the bank, in the first person', () => {
  for (const question of page.questions) {
    const answer = answerTo(question, page);
    expect(answer).not.toEqual(unknownAnswer(page));
    expect(answer.text).not.toContain('Robin');
  }
  const payments = answerTo('What has Robin done in payments?', page);
  expect(payments.text).toBe(
    'At Quillfeather Systems I worked on moving card payments onto a queue so a slow card network never drops a payment.',
  );
  expect(payments.points).toContain('Failed payments fell from 4% to 0.6% in the first quarter.');
});

test('a question that the page cannot answer says so plainly, in the first person', () => {
  expect(answerTo('What is Robin’s salary expectation?', page)).toEqual({
    text: 'I have not shared that.',
    points: ['You can write to me at robin.vale@example.com.'],
  });
});

test('the contact answer leaves out the empty phone field', () => {
  const answer = answerTo('How can I reach Robin?', page);
  expect(answer.text).toBe('You can reach me here.');
  expect(answer.points).toContain('Email: robin.vale@example.com');
  expect(answer.points.join(' ')).not.toContain('Phone');
});
