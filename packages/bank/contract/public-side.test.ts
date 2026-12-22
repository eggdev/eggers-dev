import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import * as PublicBank from '@repo/bank/contract/public';
import * as ContractFields from '@repo/sync/contract/fields';

const at = '2026-11-21T12:00:00.000Z';

const role = (id: string, fields: Partial<Role> = {}): Role => ({
  id,
  employer: `Employer ${id}`,
  title: 'Engineer',
  start: '2020-01',
  end: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

const project = (id: string, roleId: string, fields: Partial<Project> = {}): Project => ({
  id,
  roleId,
  name: `Project ${id}`,
  context: '',
  action: '',
  result: '',
  learning: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

const fact = (id: string, projectId: string, fields: Partial<Fact> = {}): Fact => ({
  id,
  projectId,
  text: `Fact ${id}.`,
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

/** Each text of a projection, joined, so a test can ask whether a word is anywhere in it. */
const textOf = (value: unknown) => JSON.stringify(value);

test('a side role goes to the side projects, apart from the work history, and a private one stays off', () => {
  const bank = PublicBank.publicBankOf(
    [
      role('r1', { employer: 'NBA' }),
      role('s1', {
        kind: 'side',
        employer: 'Basketball',
        title: 'Creator',
        website: 'https://basketball.example',
        start: '2024-03',
        legalName: 'Basketball Labs LLC',
        standardTitle: 'Founder',
        location: 'Oslo, Norway',
      }),
      role('s2', { kind: 'side', employer: 'Secret app', private: true }),
    ],
    [project('p1', 's1', { name: 'Shot tracker' }), project('p2', 's2'), project('p3', 'r1')],
    [fact('f1', 'p1', { text: 'Tracks 40 shots a minute.' }), fact('f2', 'p2')],
  );
  expect(bank.roles.map((item) => item.employer)).toEqual(['NBA']);
  expect(bank.sideProjects).toEqual([
    {
      employer: 'Basketball',
      website: 'https://basketball.example',
      title: 'Creator',
      start: '2024-03',
      end: '',
      projects: [
        expect.objectContaining({ name: 'Shot tracker', facts: ['Tracks 40 shots a minute.'] }),
      ],
    },
  ]);
  // A side project carries no field that only an employer has, even one the owner filled before.
  for (const word of [
    'legalName',
    'standardTitle',
    'location',
    'Basketball Labs',
    'Founder',
    'Oslo',
  ]) {
    expect(textOf(bank.sideProjects)).not.toContain(word);
  }
  expect(textOf(bank)).not.toContain('Secret app');
  expect(textOf(bank)).not.toContain('Fact f2');
  expect(ContractFields.matches(PublicBank.publicBankFields, bank)).toBe(true);
  // A public bank from before side projects has none, and still matches.
  const { sideProjects: _, ...older } = bank;
  expect(ContractFields.matches(PublicBank.publicBankFields, older)).toBe(true);
});
