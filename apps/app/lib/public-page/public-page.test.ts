import { expect, test } from 'bun:test';

import type { PublicProfile } from '@repo/profile/contract/checks';

import { publicPageOf } from '@/lib/public-page/public-page-of';
import { answerTo, unknownAnswer } from '@/lib/sample/answers';
import { roles } from '@/lib/sample/data';
import { sampleBank } from '@/lib/sample/owner';

/** An invented public profile, as the public route of the API returns it. */
const profile: PublicProfile = {
  name: 'Robin Vale',
  headline: 'Backend engineer who makes payments boring',
  pitch: 'I like the parts of a product that nobody notices when they work.',
  email: 'robin.vale@example.com',
  phone: '',
  place: 'Lisbon, open to remote work in Europe',
  links: [
    { label: 'example.com/robin', url: 'https://example.com/robin' },
    { label: 'Code', url: 'https://code.example.com/rvale' },
  ],
  searchTitle: '',
  searchDescription: '',
  previewImage: '',
  showInSearch: true,
  updatedAt: '2026-11-21T12:00:00.000Z',
};
const sampleOwner = { profile, ...sampleBank };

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

const loaded = publicPageOf(sampleOwner);
if (!loaded) {
  throw new Error('The sample owner has a name, so the page has a profile.');
}
const page = loaded;

test('the loader returns no fact that the owner marked private', () => {
  expect(privateFacts.length).toBeGreaterThan(0);
  const sent = JSON.stringify(page);
  for (const fact of privateFacts) {
    expect(sent).not.toContain(fact);
  }
  expect(sent).not.toContain('handbook');
});

test('the loader leaves out each contact field that is empty', () => {
  expect(page.contact).toEqual({
    email: 'robin.vale@example.com',
    place: 'Lisbon, open to remote work in Europe',
    links: profile.links,
  });
  const bare = publicPageOf({ ...sampleOwner, profile: { ...profile, email: '', links: [] } });
  expect(bare?.contact).toEqual({ place: 'Lisbon, open to remote work in Europe' });
});

test('a profile with no name gives no public page', () => {
  expect(publicPageOf({ ...sampleOwner, profile: { ...profile, name: ' ' } })).toBe(null);
});

test('the suggested questions use the first name of the real profile', () => {
  const renamed = publicPageOf({ ...sampleOwner, profile: { ...profile, name: 'Sam Okafor' } });
  expect(renamed?.first).toBe('Sam');
  expect(renamed?.questions).toContain('How can I reach Sam?');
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
