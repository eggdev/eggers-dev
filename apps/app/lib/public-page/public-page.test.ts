import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { publicBankOf } from '@repo/bank/contract/public';
import type { PublicProfile } from '@repo/profile/contract/checks';

import { publicPageOf } from '@/lib/public-page/public-page-of';
import { answerTo, unknownAnswer } from '@/lib/sample/answers';
import { questionsAbout } from '@/lib/sample/owner';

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
const at = '2026-11-21T12:00:00.000Z';
const role = (id: string, employer: string, fields: Partial<Role> = {}): Role => ({
  id,
  employer,
  title: 'Engineer',
  start: '2020-01',
  end: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});
const project = (
  id: string,
  roleId: string,
  name: string,
  fields: Partial<Project> = {},
): Project => ({
  id,
  roleId,
  name,
  context: '',
  action: '',
  result: '',
  learning: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});
const fact = (id: string, projectId: string, text: string, isPrivate = false): Fact => ({
  id,
  projectId,
  text,
  private: isPrivate,
  createdAt: at,
  updatedAt: at,
});

/** An invented bank with private parts, as the API reads it before it picks the public part. */
const roles = [
  role('r1', 'Quillfeather Systems'),
  role('r2', 'Hidden Harbor Labs', { private: true, start: '2015-01', end: '2019-01' }),
];
const projects = [
  project('p1', 'r1', 'Moving card payments onto a queue'),
  project('p2', 'r1', 'On-call handbook', { private: true }),
  project('p3', 'r2', 'Secret route planner'),
  project('p4', '', 'Shipping label parser'),
];
const facts = [
  fact('f1', 'p1', 'Failed payments fell from 4% to 0.6% in the first quarter.'),
  fact('f2', 'p1', 'Cut the pages to the on-call engineer from 30 a month to 4.', true),
  fact('f3', 'p2', 'Wrote the first on-call handbook.'),
  fact('f4', 'p3', 'Fuel use fell by 9% across 300 trucks.'),
  fact('f5', 'p4', 'The library has 1,400 stars.'),
];
const bank = publicBankOf(roles, projects, facts);
const privateTexts = [
  'Cut the pages',
  'on-call handbook',
  'Hidden Harbor',
  'Secret route planner',
  'Fuel use fell',
];
const sampleOwner = { profile, bank, questions: questionsAbout(bank) };

/** Questions that aim at what the owner kept private. */
const probes = [
  'How did Robin cut the pages to the on-call engineer?',
  'Tell me about the on-call handbook.',
  'What did Robin do at Hidden Harbor Labs?',
  'Tell me about the secret route planner.',
  'How much fuel did the trucks save?',
  'How many on-call pages a month?',
];

const loaded = publicPageOf(sampleOwner);
if (!loaded) {
  throw new Error('The sample owner has a name, so the page has a profile.');
}
const page = loaded;

test('the page holds nothing that the owner marked private, and each public fact', () => {
  const sent = JSON.stringify(page);
  for (const text of privateTexts) {
    expect(sent).not.toContain(text);
  }
  expect(page.projects.map((item) => item.name)).toEqual([
    'Moving card payments onto a queue',
    'Shipping label parser',
  ]);
  expect(page.projects.map((item) => item.employer)).toEqual(['Quillfeather Systems', '']);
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
    for (const text of privateTexts) {
      expect({ question, said }).not.toEqual({ question, said: expect.stringContaining(text) });
    }
  }
});

test('a private project never answers, even when the question names it', () => {
  const answer = answerTo('Tell me about the on-call handbook for the payments team.', page);
  expect(answer.text).not.toContain('handbook');
  expect(answerTo('What did Robin do at Hidden Harbor Labs?', page)).toEqual(unknownAnswer(page));
});

test('each suggested question gets an answer from the bank, in the first person', () => {
  for (const question of page.questions) {
    const answer = answerTo(question, page);
    expect(answer).not.toEqual(unknownAnswer(page));
    expect(answer.text).not.toContain('Robin');
  }
  const payments = answerTo('What has Robin done in payments?', page);
  expect(payments.text).toBe(
    'At Quillfeather Systems I worked on moving card payments onto a queue.',
  );
  expect(payments.points).toEqual(['Failed payments fell from 4% to 0.6% in the first quarter.']);
  expect(answerTo('Tell me about the shipping label parser.', page).text).toBe(
    'Outside a role I worked on shipping label parser.',
  );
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
