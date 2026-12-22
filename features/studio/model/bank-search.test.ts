import { expect, test } from 'bun:test';

import * as BankSearch from '@features/studio/model/bank-search';
import * as Tree from '@repo/bank/contract/tree';

const at = '2026-11-21T12:00:00.000Z';
const stamps = { private: false, createdAt: at, updatedAt: at };
const tree = Tree.bankTree(
  [
    {
      id: 'r1',
      employer: 'Quillfeather Systems',
      title: 'Staff engineer',
      start: '2021-03',
      end: '',
      ...stamps,
    },
    {
      id: 'r2',
      employer: 'Brambleworks',
      title: 'Engineer',
      start: '2015-01',
      end: '2020-01',
      ...stamps,
    },
  ],
  [
    {
      id: 'p1',
      roleId: 'r1',
      name: 'Payments queue',
      context: '',
      action: '',
      result: '',
      learning: '',
      ...stamps,
    },
    {
      id: 'p2',
      roleId: 'r2',
      name: 'Build cache',
      context: '',
      action: '',
      result: '',
      learning: '',
      ...stamps,
    },
  ],
  [
    { id: 'f1', projectId: 'p1', text: 'Failed payments fell to 0.6%.', ...stamps },
    { id: 'f2', projectId: 'p2', text: 'The wait fell from 40 minutes to 6.', ...stamps },
  ],
);

test('no words keep the whole tree, and no fact counts as a match', () => {
  const hits = BankSearch.searchBank(tree, BankSearch.wordsOf('  '));
  expect(hits.roles.map((hit) => hit.role.id)).toEqual(['r1', 'r2']);
  expect(hits.roles.flatMap((hit) => hit.projects.flatMap((project) => project.matches))).toEqual(
    [],
  );
});

test('a fact matches by each of its words, in any case, and keeps its project and role', () => {
  const hits = BankSearch.searchBank(tree, BankSearch.wordsOf('MINUTES fell'));
  expect(hits.count).toBe(1);
  expect(hits.roles.map((hit) => hit.role.id)).toEqual(['r2']);
  expect(hits.roles[0]?.projects[0]?.matches.map((fact) => fact.id)).toEqual(['f2']);
});

test('a role that matches keeps each project, and nonsense matches nothing', () => {
  expect(
    BankSearch.searchBank(tree, BankSearch.wordsOf('quillfeather')).roles[0]?.projects.map(
      (hit) => hit.project.id,
    ),
  ).toEqual(['p1']);
  const none = BankSearch.searchBank(tree, BankSearch.wordsOf('zzqqxx'));
  expect(none).toEqual({ roles: [], outside: [], count: 0 });
});
