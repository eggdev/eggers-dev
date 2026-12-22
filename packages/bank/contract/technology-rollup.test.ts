import { describe, expect, test } from 'bun:test';

import type { Project, ProjectTechnology, Role, TechnologyStatus } from '@repo/bank/contract/bank';
import * as Bank from '@repo/bank/contract/bank';
import * as TechnologyRollup from '@repo/bank/contract/technology-rollup';

const at = (day: number) => `2026-11-${String(day).padStart(2, '0')}T12:00:00.000Z`;

function role(id: string, start: string, end: string, extra: Partial<Role> = {}): Role {
  const fields = { employer: id, website: '', title: '', private: false };
  return { id, ...fields, start, end, createdAt: at(1), updatedAt: at(1), ...extra };
}

function project(id: string, roleId: string, day: number, extra: Partial<Project> = {}): Project {
  const parts = { name: id, context: '', action: '', result: '', learning: '' };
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

/** A role held now, one that ended, one older still, and projects in each and in none. */
const roles = [
  role('old', '2015-01', '2017-06'),
  role('now', '2022-03', ''),
  role('past', '2018-01', '2021-12'),
];
const projects = [
  project('side', '', 2),
  project('side-active', '', 3, { active: true }),
  project('past-a', 'past', 4),
  project('now-a', 'now', 5),
  project('old-a', 'old', 6),
  project('past-b-active', 'past', 7, { active: true }),
  project('now-b', 'now', 8),
  project('lost', 'gone', 9),
];

describe('the latest projects', () => {
  test('active ones first, then by the dates of their role, then those of no employer', () => {
    expect(TechnologyRollup.latestFirst(projects, roles).map((item) => item.id)).toEqual([
      'past-b-active',
      'side-active',
      'now-b',
      'now-a',
      'past-a',
      'old-a',
      'lost',
      'side',
    ]);
  });

  test('a project saved before the switch reads as not active', () => {
    const { active: _active, ...saved } = project('saved', 'now', 1);
    expect(
      TechnologyRollup.latestFirst([saved, project('side', '', 2)], roles).map((item) => item.id),
    ).toEqual(['saved', 'side']);
  });
});

describe('the roll-up of technologies', () => {
  const technologies = [
    chip('now-a', 'nextjs', 'Next.js'),
    chip('past-a', 'nextjs', 'Next.js'),
    chip('side', 'nextjs', 'Next.js'),
    chip('side-active', 'go', 'Go'),
    chip('now-b', 'go', 'Go', 'suggested'),
    chip('old-a', 'go', 'Go', 'dismissed'),
    chip('past-b-active', 'temporal', 'Temporal'),
    chip('deleted-project', 'nextjs', 'Next.js'),
  ];

  test('counts each confirmed technology once per project, the most used first', () => {
    expect(TechnologyRollup.technologiesOf(projects, roles, technologies)).toEqual([
      {
        key: 'nextjs',
        name: 'Next.js',
        kind: 'framework',
        count: 3,
        projectIds: ['now-a', 'past-a', 'side'],
        roleIds: ['now', 'past'],
      },
      {
        key: 'temporal',
        name: 'Temporal',
        kind: null,
        count: 1,
        projectIds: ['past-b-active'],
        roleIds: ['past'],
      },
      {
        key: 'go',
        name: 'Go',
        kind: 'language',
        count: 1,
        projectIds: ['side-active'],
        roleIds: [],
      },
    ]);
  });

  test('a suggestion or a dismissed technology never counts', () => {
    const only = [chip('now-a', 'go', 'Go', 'suggested'), chip('now-b', 'go', 'Go', 'dismissed')];
    expect(TechnologyRollup.technologiesOf(projects, roles, only)).toEqual([]);
  });

  test('the public roll-up leaves out private projects and the projects of a private role', () => {
    const privateRoles = roles.map((item) =>
      item.id === 'past' ? { ...item, private: true } : item,
    );
    const privateProjects = projects.map((item) =>
      item.id === 'side' ? { ...item, private: true } : item,
    );
    const shown = TechnologyRollup.publicTechnologiesOf(
      privateProjects,
      privateRoles,
      technologies,
    );
    expect(shown.map((use) => [use.key, use.count, use.projectIds, use.roleIds])).toEqual([
      // A tie goes to the latest project, and an active one is the latest.
      ['go', 1, ['side-active'], []],
      ['nextjs', 1, ['now-a'], ['now']],
    ]);
  });

  test('the public roll-up leaves out a project whose role is gone', () => {
    const lost = [chip('lost', 'rust', 'Rust')];
    expect(TechnologyRollup.technologiesOf(projects, roles, lost).map((use) => use.count)).toEqual([
      1,
    ]);
    expect(TechnologyRollup.publicTechnologiesOf(projects, roles, lost)).toEqual([]);
  });
});

describe('a technology typed before the catalog knew it', () => {
  test('counts as the catalog entry, once a project, beside a new entry of it', () => {
    const uses = TechnologyRollup.technologiesOf(projects, roles, [
      chip('now-a', 'modelcontextprotocol', 'Model Context Protocol'),
      chip('now-a', 'mcp', 'MCP'),
      chip('past-a', 'modelcontextprotocol', 'Model Context Protocol'),
    ]);
    expect(uses.map((use) => [use.key, use.count, use.projectIds, use.kind])).toEqual([
      ['mcp', 2, ['now-a', 'past-a'], 'tool'],
    ]);
  });
});
