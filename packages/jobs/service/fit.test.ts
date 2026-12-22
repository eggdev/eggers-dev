import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import * as Technologies from '@repo/bank/contract/technologies';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as Fit from '@repo/jobs/service/fit';
import * as FitTechnologies from '@repo/jobs/service/fit-technologies';

const at = '2026-11-01T00:00:00.000Z';

const role = (id: string, fields: Partial<Role>): Role => ({
  id,
  employer: 'Quillfeather Systems',
  title: 'Senior Engineer',
  standardTitle: 'Senior Software Engineer',
  location: 'Oslo, Norway',
  start: '2019-03',
  end: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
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

test('a side role reads as a side project of the person, never as a role at an employer, and its facts stay evidence', () => {
  const prompt = Fit.bankPromptOf(
    {
      roles: [
        role('r1', {}),
        role('s1', {
          kind: 'side',
          employer: 'Basketball',
          title: 'Creator',
          standardTitle: '',
          location: '',
          start: '2024-03',
        }),
      ],
      projects: [project('p1', 'r1', 'Payments queue'), project('p2', 's1', 'Shot tracker')],
      facts: [
        fact('f1', 'p1', 'Failed payments fell to 0.6%.'),
        fact('f2', 'p2', 'Tracks 40 shots a minute.'),
      ],
      technologies: [],
    },
    Preferences.noPreferences,
  );
  const lines = prompt.context.split('\n');
  expect(lines).toContain('Role: Senior Engineer at Quillfeather Systems, 2019-03 to now');
  expect(lines).toContain('  Standard title: Senior Software Engineer');
  expect(lines).toContain('Side project: Basketball. Their part: Creator, 2024-03 to now');
  expect(prompt.context).not.toContain('at Basketball');
  // Its facts get short IDs, so a strength or a qualification may cite them.
  expect(prompt.factIdOf.get('F1')).toBe('f2');
  expect(lines).toContain('    [F1] Tracks 40 shots a minute.');
  expect(Fit.fitInstructions).toContain('its months are not years of employment');
});

test('a posting that says "MCP" finds a project whose entry was typed as "Model Context Protocol"', () => {
  const bank = {
    roles: [role('r1', {})],
    projects: [project('p1', 'r1', 'Ledger agents')],
    facts: [fact('f1', 'p1', 'Agents call the ledger 40,000 times a day.')],
    technologies: [
      {
        id: 'p1:modelcontextprotocol',
        projectId: 'p1',
        key: 'modelcontextprotocol',
        name: 'Model Context Protocol',
        status: 'confirmed' as const,
        source: 'owner' as const,
        evidence: '',
        createdAt: at,
        updatedAt: at,
      },
    ],
  };
  const matched = FitTechnologies.technologyMatchOf(
    Technologies.findTechnologies(['You will build MCP servers.']),
    bank,
  );
  expect(matched).toEqual([{ key: 'mcp', name: 'MCP', count: 1, projectIds: ['p1'] }]);
  const prompt = Fit.bankPromptOf(bank, Preferences.noPreferences);
  expect(prompt.technologyKeys.has('mcp')).toBe(true);
  const [skill] = FitTechnologies.skillEvidenceOf(matched, [], {
    texts: ['You will build MCP servers.'],
    confirmed: prompt.technologyKeys,
    factIdsOf: () => [],
  });
  expect(skill).toMatchObject({ name: 'MCP', status: 'found', projectIds: ['p1'] });
});
