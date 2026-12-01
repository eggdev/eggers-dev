import { expect, test } from 'bun:test';

import { resumeSections, resumeText } from '@features/studio/components/resume-export';
import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { bankTree } from '@repo/bank/contract/tree';
import { emptyProfile } from '@repo/profile/contract/profile';

const at = '2026-11-30T00:00:00.000Z';
const role = (id: string, title: string, employer: string, start: string, end = ''): Role => ({
  id,
  employer,
  title,
  start,
  end,
  private: false,
  createdAt: at,
  updatedAt: at,
});
const project = (id: string, roleId: string, name: string): Project => ({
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
});
const fact = (id: string, projectId: string, text: string): Fact => ({
  id,
  projectId,
  text,
  private: false,
  createdAt: at,
  updatedAt: at,
});

const tree = bankTree(
  [
    role('r-old', 'Engineer', 'Brindlewood Maps', '2018-02', '2020-12'),
    role('r-now', 'Platform Engineer', 'Quillfeather Systems', '2021-03'),
  ],
  [
    project('p-queue', 'r-now', 'Payments queue'),
    project('p-maps', 'r-old', 'Map tiles'),
    project('p-talk', '', 'Conference talk'),
  ],
  [
    fact('f-backlog', 'p-queue', 'Cut the queue backlog by 40 percent in one quarter.'),
    fact('f-guide', 'p-queue', 'Wrote the on-call guide that new engineers use.'),
    fact('f-tiles', 'p-maps', 'Moved tile rendering to a queue.'),
    fact('f-talk', 'p-talk', 'Spoke about queues at a regional conference.'),
  ],
);
const profile = {
  ...emptyProfile(at),
  name: 'Ada Example',
  email: 'ada@example.com',
  place: 'Oslo',
  links: [{ label: 'Site', url: 'https://ada.example' }],
};

test('the export is a resume: header, then each role from the bank, its projects, and their lines in part order', () => {
  const sections = resumeSections(
    [
      {
        part: 'Learning',
        text: 'Spoke about queues at a regional conference.',
        factIds: ['f-talk'],
      },
      { part: 'Result', text: 'Cut the queue backlog by 40 percent', factIds: ['f-backlog'] },
      { part: 'Action', text: 'Moved tile rendering to a queue.', factIds: ['f-tiles'] },
      { part: 'Action', text: 'Wrote the on-call guide', factIds: ['f-guide'] },
      { part: 'Result', text: 'Cut the queue backlog by 90 percent', factIds: ['f-backlog'] },
      { part: 'Context', text: 'Led the platform team.', factIds: ['f-removed'] },
    ],
    tree,
  );
  expect(
    sections.flatMap((section) => section.projects.flatMap((p) => p.entries.map((e) => e.index))),
  ).toEqual([3, 1, 2, 0]);
  expect(resumeText(profile, sections)).toBe(
    [
      'Ada Example\nada@example.com · Oslo · https://ada.example',
      [
        'Platform Engineer, Quillfeather Systems · Mar 2021 – present',
        '',
        'Payments queue',
        '• Wrote the on-call guide',
        '• Cut the queue backlog by 40 percent',
      ].join('\n'),
      [
        'Engineer, Brindlewood Maps · Feb 2018 – Dec 2020',
        '',
        'Map tiles',
        '• Moved tile rendering to a queue.',
      ].join('\n'),
      [
        'Other projects',
        '',
        'Conference talk',
        '• Spoke about queues at a regional conference.',
      ].join('\n'),
    ].join('\n\n'),
  );
});

test('an empty profile adds no blank header, and a resume with no supported line has no section', () => {
  const sections = resumeSections(
    [{ part: 'Action', text: 'Wrote the on-call guide', factIds: ['f-guide'] }],
    tree,
  );
  expect(resumeText(undefined, sections)).toBe(
    'Platform Engineer, Quillfeather Systems · Mar 2021 – present\n\nPayments queue\n• Wrote the on-call guide',
  );
  expect(
    resumeSections([{ part: 'Action', text: 'Invented line', factIds: ['f-guide'] }], tree),
  ).toEqual([]);
});
