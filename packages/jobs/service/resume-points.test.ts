import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import type { FitPoint } from '@repo/jobs/contract/fit-checks';
import { groundingOf } from '@repo/jobs/contract/resume-grounding';
import { coveredLines } from '@repo/jobs/service/resume-points';

const at = '2026-12-01T00:00:00.000Z';
const stamps = { private: false, createdAt: at, updatedAt: at };
const role = (id: string, employer: string): Role => ({
  id,
  employer,
  title: 'Engineer',
  start: '2021-01',
  end: '',
  ...stamps,
});
const project = (id: string, roleId: string): Project => ({
  id,
  roleId,
  name: id,
  context: '',
  action: '',
  result: '',
  learning: '',
  ...stamps,
});
const fact = (id: string, projectId: string, text: string): Fact => ({
  id,
  projectId,
  text,
  ...stamps,
});

/** The same sentence in two roles. */
const grounding = groundingOf({
  roles: [role('r-now', 'Quillfeather Systems'), role('r-old', 'Brindlewood Maps')],
  projects: [project('p-now', 'r-now'), project('p-old', 'r-old')],
  facts: [
    fact('f-now', 'p-now', 'Wrote the on-call guide.'),
    fact('f-old', 'p-old', 'Wrote the on-call guide.'),
  ],
  technologies: [],
  profile: { headline: '', pitch: '' },
});
const profile = { headline: '', pitch: '' };
const point = (factIds: Array<string>): FitPoint => ({
  kind: 'duty',
  text: 'Write on-call guides',
  status: 'found',
  factIds,
});

test('a backed point gets its line by its fact, even when another role holds the same sentence', () => {
  const lines = coveredLines(
    [{ part: 'Action', text: 'Wrote the on-call guide.', factIds: ['f-now'] }],
    [point(['f-old'])],
    grounding,
    profile,
  );
  expect(lines.map((line) => [line.text, line.factIds])).toEqual([
    ['Wrote the on-call guide.', ['f-now']],
    ['Wrote the on-call guide.', ['f-old']],
  ]);
});

test('only a bullet answers a point, and an answered point gets nothing more', () => {
  const summary = { part: 'Summary' as const, text: 'Writes guides.', factIds: ['f-now'] };
  expect(coveredLines([summary], [point(['f-now'])], grounding, profile)).toHaveLength(2);
  const bullet = { part: 'Action' as const, text: 'Wrote the on-call guide.', factIds: ['f-now'] };
  expect(coveredLines([bullet], [point(['f-now'])], grounding, profile)).toEqual([bullet]);
  expect(
    coveredLines([], [{ ...point(['f-now']), status: 'unclear' }], grounding, profile),
  ).toEqual([]);
});
