import { expect, test } from 'bun:test';

import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import { publicBankOf } from '@repo/bank/contract/public';
import type { PublicProfile } from '@repo/profile/contract/checks';

import { publicPageOf } from '@/lib/public-page/public-page-of';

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
const sampleOwner = { profile, bank, chat: true, resume: false };

const loaded = publicPageOf(sampleOwner);
if (!loaded) {
  throw new Error('The sample owner has a name, so the page has a profile.');
}
const page = loaded;

test('the page holds nothing that the owner marked private, and suggests questions about the public parts', () => {
  const sent = JSON.stringify(page);
  for (const text of privateTexts) {
    expect(sent).not.toContain(text);
  }
  expect(page.questions).toEqual([
    'What did Robin do on Moving card payments onto a queue?',
    'What did Robin do on Shipping label parser?',
    'What did Robin do at Quillfeather Systems?',
    'How can I reach Robin?',
  ]);
  expect(page.chat).toBe(true);
});

test('with no chat the page suggests no question, and carries no fact of the bank', () => {
  const quiet = publicPageOf({ ...sampleOwner, chat: false });
  expect(quiet?.questions).toEqual([]);
  expect(quiet?.chat).toBe(false);
  expect(JSON.stringify(quiet)).not.toContain('0.6%');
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

const chip = (projectId: string, name: string): ProjectTechnology => ({
  id: `${projectId}:${name}`,
  projectId,
  key: name.toLowerCase(),
  name,
  status: 'confirmed',
  source: 'owner',
  evidence: '',
  createdAt: at,
  updatedAt: at,
});

test('the questions ask about the technology that the most public projects use, never a private one', () => {
  const technologies = [
    chip('p1', 'Go'),
    chip('p1', 'TypeScript'),
    chip('p4', 'TypeScript'),
    chip('p2', 'Rust'),
    chip('p3', 'Rust'),
    { ...chip('p4', 'Rust'), status: 'suggested' as const },
  ];
  const owner = { ...sampleOwner, bank: publicBankOf(roles, projects, facts, technologies) };
  expect(publicPageOf(owner)?.questions).toEqual([
    'What did Robin do on Moving card payments onto a queue?',
    'What did Robin do on Shipping label parser?',
    'What did Robin do at Quillfeather Systems?',
    'How many projects has Robin used TypeScript on?',
    'How can I reach Robin?',
  ]);
  expect(publicPageOf({ ...owner, chat: false })?.questions).toEqual([]);
});

test('the suggested questions use the first name of the real profile', () => {
  const renamed = publicPageOf({ ...sampleOwner, profile: { ...profile, name: 'Sam Okafor' } });
  expect(renamed?.first).toBe('Sam');
  expect(renamed?.questions).toContain('How can I reach Sam?');
});

test('a side project is never the employer of a question, and its projects count as public projects', () => {
  const side = role('s1', 'Basketball', { kind: 'side', title: 'Creator', start: '2024-03' });
  const owner = {
    ...sampleOwner,
    bank: publicBankOf([side], [project('p5', 's1', 'Shot tracker')], [], [chip('p5', 'Swift')]),
  };
  expect(publicPageOf(owner)?.questions).toEqual([
    'What did Robin do on Shot tracker?',
    'How many projects has Robin used Swift on?',
    'How can I reach Robin?',
  ]);
});
