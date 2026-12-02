import { expect, test } from 'bun:test';

import type { Role } from '@repo/bank/contract/bank';
import { studioPromptOf } from '@repo/chat/service/studio-chat';

const at = '2026-11-01T00:00:00.000Z';

const role = (id: string, fields: Partial<Role>): Role => ({
  id,
  employer: 'Quillfeather Systems',
  title: 'Engineer',
  start: '2019-03',
  end: '2023-01',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});

test('the studio prompt names a side role as the person’s own project, with its part', () => {
  const project = {
    id: 'p1',
    roleId: 's1',
    name: 'Shot tracker',
    context: '',
    action: '',
    result: '',
    learning: '',
    private: false,
    createdAt: at,
    updatedAt: at,
  };
  const { context } = studioPromptOf({
    roles: [
      role('r1', {}),
      role('s1', {
        kind: 'side',
        employer: 'Basketball',
        title: 'Creator',
        end: '',
        private: true,
      }),
    ],
    projects: [project, { ...project, id: 'p2', roleId: 'r1', name: 'Payments queue' }],
    facts: [],
  });
  const lines = context.split('\n');
  expect(lines).toContain('Role: Engineer at Quillfeather Systems, 2019-03 to 2023-01');
  expect(lines).toContain(
    'Side project of their own, not an employer: Basketball. Their part: Creator, 2019-03 to now (private)',
  );
  expect(context).not.toContain('at Basketball');
});
