import { expect, test } from 'bun:test';

import type { Project, ProjectTechnology, Role, TechnologyStatus } from '@repo/bank/contract/bank';
import * as Bank from '@repo/bank/contract/bank';
import * as PublicTechnologies from '@repo/bank/contract/public-technologies';

const at = (day: number) => `2026-11-${String(day).padStart(2, '0')}T12:00:00.000Z`;

function role(id: string, start: string, end: string, extra: Partial<Role> = {}): Role {
  const fields = { employer: id, website: '', title: '', private: false };
  return { id, ...fields, start, end, createdAt: at(1), updatedAt: at(1), ...extra };
}

function project(id: string, roleId: string, day: number, extra: Partial<Project> = {}): Project {
  const parts = { name: `Project ${id}`, context: '', action: '', result: '', learning: '' };
  return { id, roleId, ...parts, private: false, createdAt: at(day), updatedAt: at(day), ...extra };
}

function chip(
  projectId: string,
  key: string,
  name: string,
  status: TechnologyStatus = 'confirmed',
): ProjectTechnology {
  return {
    id: Bank.technologyIdOf(projectId, key),
    projectId,
    key,
    name,
    status,
    source: 'found',
    evidence: '',
    createdAt: at(1),
    updatedAt: at(1),
  };
}

const roles = [
  role('now', '2022-03', ''),
  role('past', '2018-01', '2021-12'),
  role('hidden', '2016-01', '2017-12', { private: true }),
];
const projects = [
  project('a', 'past', 2),
  project('b', 'now', 3),
  project('c', 'now', 4),
  project('d', '', 5, { active: true }),
  project('e', 'now', 6, { private: true }),
  project('f', 'hidden', 7),
];
const technologies = [
  ...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => chip(id, 'nextjs', 'Next.js')),
  chip('b', 'postgresql', 'PostgreSQL'),
  chip('e', 'rust', 'Rust'),
  chip('f', 'elixir', 'Elixir'),
  chip('a', 'go', 'Go', 'suggested'),
];

test('the summary counts only confirmed technologies of public projects, with the latest of each, the active first', () => {
  const summary = PublicTechnologies.publicTechnologySummaryOf(roles, projects, technologies);
  expect(summary.technologies).toEqual([
    {
      key: 'nextjs',
      name: 'Next.js',
      count: 4,
      latest: [
        { name: 'Project d', active: true },
        { name: 'Project c', active: false },
        { name: 'Project b', active: false },
      ],
    },
    {
      key: 'postgresql',
      name: 'PostgreSQL',
      count: 1,
      latest: [{ name: 'Project b', active: false }],
    },
  ]);
  expect(summary.latestProjects).toEqual([
    { name: 'Project d', active: true, technologies: ['Next.js'] },
    { name: 'Project c', active: false, technologies: ['Next.js'] },
    { name: 'Project b', active: false, technologies: ['Next.js', 'PostgreSQL'] },
    { name: 'Project a', active: false, technologies: ['Next.js'] },
  ]);
  // Nothing of the private project, the project of the private role or a suggestion is in it.
  const text = JSON.stringify(summary);
  for (const hidden of ['Project e', 'Project f', 'Rust', 'Elixir', 'Go']) {
    expect(text).not.toContain(hidden);
  }
});

test('a technology names every active project among its latest, and an untitled project by a word', () => {
  const many = ['p1', 'p2', 'p3', 'p4'].map((id, day) =>
    project(id, '', day + 2, { active: true, name: id === 'p4' ? ' ' : `Project ${id}` }),
  );
  const summary = PublicTechnologies.publicTechnologySummaryOf(
    [],
    [...many, project('p5', '', 9)],
    [...many, project('p5', '', 9)].map((item) => chip(item.id, 'react', 'React')),
  );
  const [react] = summary.technologies;
  expect(react?.count).toBe(5);
  expect(react?.latest).toHaveLength(4);
  expect(react?.latest.every((item) => item.active)).toBe(true);
  expect(react?.latest.map((item) => item.name)).toContain('Untitled');
  expect(summary.latestProjects).toHaveLength(PublicTechnologies.summaryLimits.latestProjects);
});

test('a bank with no confirmed technology gives an empty summary', () => {
  expect(PublicTechnologies.publicTechnologySummaryOf(roles, projects, [])).toEqual({
    technologies: [],
    latestProjects: [],
  });
});
