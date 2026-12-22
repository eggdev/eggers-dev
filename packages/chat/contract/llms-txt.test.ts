import { expect, test } from 'bun:test';

import type { PublicBank } from '@repo/bank/contract/public';
import * as LlmsTxt from '@repo/chat/contract/llms-txt';
import type { PublicProfile } from '@repo/profile/contract/checks';

const profile: PublicProfile = {
  name: 'Brendan Eggers',
  headline: 'Director of SWE — AI Systems',
  pitch: 'Building verified production AI.',
  email: 'brendan@eggers.dev',
  phone: '',
  place: 'White Plains, NY',
  links: [{ label: 'GitHub', url: 'https://github.com/eggdev' }],
  searchTitle: '',
  searchDescription: '',
  previewImage: '',
  showInSearch: true,
  updatedAt: '2026-12-22T00:00:00.000Z',
};

const bank: PublicBank = {
  roles: [
    {
      employer: 'LV Collective',
      website: '',
      title: 'Director of Software Engineering',
      start: '2024-01',
      end: '2026-12',
      location: 'Remote',
      projects: [
        {
          name: 'Loan & Entity MCP',
          context: 'Recall parity check.',
          action: '',
          result: 'Zero diffs.',
          learning: '',
          facts: ['1,203 production recall cases, zero parity diffs.'],
          technologies: ['TypeScript', 'MCP'],
        },
      ],
    },
  ],
  projects: [],
};

test('generates structured Markdown strictly from public profile and bank', () => {
  const md = LlmsTxt.publicLlmsTxtOf(profile, bank, 'https://eggers.dev');
  expect(md).toContain('# Brendan Eggers');
  expect(md).toContain('> Director of SWE — AI Systems');
  expect(md).toContain('- Website: https://eggers.dev/');
  expect(md).toContain('- Resume (PDF): https://eggers.dev/resume.pdf');
  expect(md).toContain('### Director of Software Engineering at LV Collective (2024-01–2026-12)');
  expect(md).toContain('#### Loan & Entity MCP');
  expect(md).toContain('- 1,203 production recall cases, zero parity diffs.');
});
