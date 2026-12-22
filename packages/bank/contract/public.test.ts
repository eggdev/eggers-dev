import { expect, test } from 'bun:test';

import type {
  Fact,
  Project,
  ProjectTechnology,
  Role,
  TechnologyStatus,
} from '@repo/bank/contract/bank';
import * as Bank from '@repo/bank/contract/bank';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import * as PublicBank from '@repo/bank/contract/public';
import * as Tree from '@repo/bank/contract/tree';
import * as ContractFields from '@repo/sync/contract/fields';

const at = '2026-11-21T12:00:00.000Z';

function role(id: string, fields: Partial<Role> = {}): Role {
  return {
    id,
    employer: `Employer ${id}`,
    title: 'Engineer',
    start: '2020-01',
    end: '',
    private: false,
    createdAt: at,
    updatedAt: at,
    ...fields,
  };
}

function project(id: string, roleId: string, fields: Partial<Project> = {}): Project {
  return {
    id,
    roleId,
    name: `Project ${id}`,
    context: `Context ${id}`,
    action: `Action ${id}`,
    result: `Result ${id}`,
    learning: `Learning ${id}`,
    private: false,
    createdAt: at,
    updatedAt: at,
    ...fields,
  };
}

function fact(id: string, projectId: string, fields: Partial<Fact> = {}): Fact {
  return {
    id,
    projectId,
    text: `Fact ${id}.`,
    private: false,
    createdAt: at,
    updatedAt: at,
    ...fields,
  };
}

/** Each text of a projection, joined, so a test can ask whether a word is anywhere in it. */
const textOf = (value: unknown) => JSON.stringify(value);

test('a private fact hides itself, and its public siblings stay', () => {
  const bank = PublicBank.publicBankOf(
    [role('r1')],
    [project('p1', 'r1')],
    [fact('f1', 'p1'), fact('f2', 'p1', { private: true }), fact('f3', 'p1')],
  );
  expect(bank.roles[0]?.projects[0]?.facts).toEqual(['Fact f1.', 'Fact f3.']);
  expect(textOf(bank)).not.toContain('f2');
});

test('a private project hides itself, its four parts and every fact, even a public one', () => {
  const bank = PublicBank.publicBankOf(
    [role('r1')],
    [project('p1', 'r1', { private: true }), project('p2', 'r1')],
    [fact('f1', 'p1'), fact('f2', 'p2')],
  );
  expect(bank.roles[0]?.projects.map((item) => item.name)).toEqual(['Project p2']);
  for (const hidden of ['Project p1', 'Context p1', 'Learning p1', 'Fact f1.']) {
    expect(textOf(bank)).not.toContain(hidden);
  }
});

test('a private role hides itself, its projects and their facts', () => {
  const bank = PublicBank.publicBankOf(
    [
      role('r1', { private: true, employer: 'Hidden Works' }),
      role('r2', { start: '2010-01', end: '2015-01' }),
    ],
    [project('p1', 'r1'), project('p2', 'r2')],
    [fact('f1', 'p1'), fact('f2', 'p2')],
  );
  expect(bank.roles.map((item) => item.employer)).toEqual(['Employer r2']);
  for (const hidden of ['Hidden Works', 'Project p1', 'Fact f1.']) {
    expect(textOf(bank)).not.toContain(hidden);
  }
});

test('the projection holds no ID, no mark, no time and no count of what it left out', () => {
  const bank = PublicBank.publicBankOf(
    [role('role-secret-id', { employer: 'Quillfeather Systems' })],
    [
      project('project-secret-id', 'role-secret-id', {
        name: 'Payments queue',
        context: 'Slow network.',
        action: 'A queue.',
        result: 'Fewer failures.',
        learning: 'Keep a fallback.',
      }),
    ],
    [
      fact('fact-secret-id', 'project-secret-id', { text: 'Shipped it.' }),
      fact('f-private', 'project-secret-id', { private: true, text: 'Kept quiet.' }),
    ],
  );
  const sent = textOf(bank);
  for (const leak of [
    'secret-id',
    'private',
    'Kept quiet',
    at,
    'createdAt',
    'updatedAt',
    'roleId',
  ]) {
    expect(sent).not.toContain(leak);
  }
  expect(ContractFields.matches(PublicBank.publicBankFields, bank)).toBe(true);
  expect(Object.keys(bank.roles[0] ?? {}).toSorted()).toEqual([
    'employer',
    'end',
    'legalName',
    'location',
    'projects',
    'standardTitle',
    'start',
    'title',
    'website',
  ]);
});

test('a public role carries its website, and a private role keeps its website off the page', () => {
  const bank = PublicBank.publicBankOf(
    [
      role('r1', { employer: 'NBA', website: 'https://nba.com' }),
      role('r2', { private: true, employer: 'Hidden Works', website: 'https://hidden.example' }),
      role('r3', { start: '2010-01', end: '2012-01' }),
    ],
    [],
    [],
  );
  expect(bank.roles.map((item) => [item.employer, item.website])).toEqual([
    ['NBA', 'https://nba.com'],
    ['Employer r3', ''],
  ]);
  expect(textOf(bank)).not.toContain('hidden.example');
  expect(ContractFields.matches(PublicBank.publicBankFields, bank)).toBe(true);
});

test('a project of no employer is public on its own, and an orphan is never public', () => {
  const bank = PublicBank.publicBankOf(
    [],
    [project('p1', ''), project('p2', 'gone-role'), project('p3', '', { private: true })],
    [fact('f1', 'p1'), fact('f2', 'p2'), fact('f3', 'gone-project')],
  );
  expect(bank.roles).toEqual([]);
  expect(bank.projects.map((item) => item.name)).toEqual(['Project p1']);
  expect(bank.projects[0]?.facts).toEqual(['Fact f1.']);
  for (const hidden of ['Project p2', 'Fact f2.', 'Fact f3.', 'Project p3']) {
    expect(textOf(bank)).not.toContain(hidden);
  }
});

test('an empty fact is left out, and each text is trimmed', () => {
  const bank = PublicBank.publicBankOf(
    [role('r1', { employer: '  Quillfeather Systems ' })],
    [project('p1', 'r1')],
    [fact('f1', 'p1', { text: '  ' }), fact('f2', 'p1', { text: ' Shipped it. ' })],
  );
  expect(bank.roles[0]?.employer).toBe('Quillfeather Systems');
  expect(bank.roles[0]?.projects[0]?.facts).toEqual(['Shipped it.']);
});

test('roles read newest first: a role held now, then by end, then by start', () => {
  const tree = Tree.bankTree(
    [
      role('old', { start: '2010-01', end: '2014-06' }),
      role('now', { start: '2021-01', end: '' }),
      role('mid', { start: '2015-01', end: '2020-12' }),
      role('blank', { start: '', end: '', createdAt: '2026-11-21T13:00:00.000Z' }),
    ],
    [],
    [],
  );
  expect(tree.roles.map((node) => node.role.id)).toEqual(['blank', 'now', 'mid', 'old']);
});

test('projects and facts keep the order the owner added them, and the count skips orphans', () => {
  const tree = Tree.bankTree(
    [role('r1')],
    [
      project('p2', 'r1', { createdAt: '2026-11-21T12:00:02.000Z' }),
      project('p1', 'r1', { createdAt: '2026-11-21T12:00:01.000Z' }),
    ],
    [
      fact('b', 'p1', { createdAt: '2026-11-21T12:00:02.000Z' }),
      fact('a', 'p1', { createdAt: '2026-11-21T12:00:01.000Z' }),
      fact('lost', 'gone'),
    ],
  );
  expect(tree.roles[0]?.projects.map((node) => node.project.id)).toEqual(['p1', 'p2']);
  expect(tree.roles[0]?.projects[0]?.facts.map((item) => item.id)).toEqual(['a', 'b']);
  expect(Tree.factCountOf(tree)).toBe(2);
});

function chip(
  projectId: string,
  name: string,
  status: TechnologyStatus = 'confirmed',
): ProjectTechnology {
  const key = name.toLowerCase();
  return {
    id: Bank.technologyIdOf(projectId, key),
    projectId,
    key,
    name,
    status,
    source: 'found',
    evidence: `We used ${name}.`,
    createdAt: at,
    updatedAt: at,
  };
}

test('a public project carries its confirmed technologies by name, and its switch "Actively working on"', () => {
  const bank = PublicBank.publicBankOf(
    [role('r1')],
    [project('p1', 'r1', { active: true }), project('p2', '')],
    [],
    [
      chip('p1', 'Vite'),
      chip('p1', 'astro'),
      chip('p1', 'Kafka', 'suggested'),
      chip('p2', 'Rust', 'dismissed'),
    ],
  );
  expect(bank.roles[0]?.projects[0]).toMatchObject({
    technologies: ['astro', 'Vite'],
    active: true,
  });
  expect(bank.projects[0]).toMatchObject({ technologies: [], active: false });
  const sent = textOf(bank);
  for (const leak of ['Kafka', 'Rust', 'We used', 'evidence', 'suggested', 'dismissed']) {
    expect(sent).not.toContain(leak);
  }
  expect(ContractFields.matches(PublicBank.publicBankFields, bank)).toBe(true);
});

test('the technologies of a private project, or of a project of a private role, stay off the page', () => {
  const bank = PublicBank.publicBankOf(
    [role('r1', { private: true }), role('r2')],
    [project('p1', 'r1'), project('p2', 'r2', { private: true }), project('p3', 'r2')],
    [],
    [chip('p1', 'Haskell'), chip('p2', 'Elixir'), chip('p3', 'Go')],
  );
  expect(textOf(bank)).not.toContain('Haskell');
  expect(textOf(bank)).not.toContain('Elixir');
  expect(bank.roles.flatMap((item) => item.projects.map((node) => node.technologies))).toEqual([
    ['Go'],
  ]);
});

test('a public bank from before the technologies, with no such fields, still matches its fields', () => {
  const saved = {
    roles: [],
    projects: [{ name: 'A', context: '', action: '', result: '', learning: '', facts: [] }],
  };
  expect(ContractFields.matches(PublicBank.publicBankFields, saved)).toBe(true);
});

const school = (id: string, fields: Partial<Education> = {}): Education => ({
  id,
  school: `School ${id}`,
  degree: 'BSc',
  field: 'Physics',
  start: '2010-09',
  end: '2014-06',
  honors: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

const certification = (id: string, fields: Partial<Certification> = {}): Certification => ({
  id,
  name: `Certificate ${id}`,
  issuer: 'Issuer',
  year: '2022',
  expires: '',
  link: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

test('a public school and certification go, a private one stays off, and an empty one is left out', () => {
  const bank = PublicBank.publicBankOf([], [], [], [], {
    education: [
      school('s1', { end: '2012-06' }),
      school('s2', { private: true, school: 'Hidden College' }),
      school('s3', { school: ' ', degree: '' }),
      school('s4', { end: '2020-06', honors: ' Cum laude ' }),
    ],
    certifications: [
      certification('c1', { year: '2019' }),
      certification('c2', { private: true, name: 'Hidden Cert' }),
      certification('c3', { year: '2024', link: 'https://example.com/badge' }),
      certification('c4', { name: '' }),
    ],
  });
  expect(textOf(bank)).not.toContain('Hidden');
  expect(bank.education?.map((item) => [item.school, item.honors])).toEqual([
    ['School s4', 'Cum laude'],
    ['School s1', ''],
  ]);
  expect(bank.certifications?.map((item) => item.name)).toEqual([
    'Certificate c3',
    'Certificate c1',
  ]);
  expect(ContractFields.matches(PublicBank.publicBankFields, bank)).toBe(true);
  expect(textOf(bank)).not.toContain('createdAt');
});

test('a public role carries its standard title, place and legal name, and a project its scope', () => {
  const bank = PublicBank.publicBankOf(
    [
      role('r1', {
        standardTitle: ' Senior Software Engineer ',
        location: 'Remote',
        legalName: 'Acme, Inc.',
      }),
    ],
    [
      project('p1', 'r1', {
        teamSize: '6 engineers',
        partners: 'Payments, Risk',
        reach: '2 million users',
      }),
    ],
    [],
  );
  expect(bank.roles[0]).toMatchObject({
    standardTitle: 'Senior Software Engineer',
    location: 'Remote',
    legalName: 'Acme, Inc.',
  });
  expect(bank.roles[0]?.projects[0]).toMatchObject({
    teamSize: '6 engineers',
    partners: 'Payments, Risk',
    reach: '2 million users',
  });
});
