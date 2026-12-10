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

/** A full resume: one bullet of a backed point, and 23 of a backfill fact. */
const cover = groundingOf({
  roles: [role('r-now', 'Quillfeather Systems'), role('r-old', 'Brindlewood Maps')],
  projects: [project('p-now', 'r-now'), project('p-old', 'r-old')],
  facts: [
    fact('f-point', 'p-now', 'Cut the queue backlog by 40 percent.'),
    fact('f-fill', 'p-now', 'Wrote the on-call guide.'),
    fact('f-open', 'p-old', 'Ran incident reviews.'),
    fact('f-omit', 'p-old', 'Coached the swim team.'),
  ],
  technologies: [],
  profile,
});
const full = [
  { part: 'Result' as const, text: 'Cut the queue backlog by 40 percent.', factIds: ['f-point'] },
  ...Array.from({ length: 23 }, (_, index) => ({
    part: 'Action' as const,
    text: `Wrote the on-call guide, part ${String(index + 1)}.`,
    factIds: ['f-fill'],
  })),
];

test('at the cap, a backed point takes the place of the last backfill bullet, never one that answers a point, and never grows the resume', () => {
  const points = [point(['f-point']), point(['f-open'])];
  const lines = coveredLines(full, points, cover, profile, {
    backfill: new Set(['f-fill', 'f-point']),
  });
  expect(lines).toHaveLength(24);
  expect(lines.at(-1)?.factIds).toEqual(['f-open']);
  expect(lines.filter((line) => line.factIds.includes('f-fill'))).toHaveLength(22);
  expect(lines[0]?.factIds).toEqual(['f-point']);
  // With no backfill bullet to give way, the point stays open.
  expect(coveredLines(full, points, cover, profile)).toEqual(full);
});

test('code never adds a fact of a role marked omit', () => {
  const omitted = new Set(['f-omit']);
  expect(
    coveredLines([], [point(['f-omit', 'f-open'])], cover, profile, { omitted }).map(
      (line) => line.factIds,
    ),
  ).toEqual([['f-open']]);
  expect(coveredLines([], [point(['f-omit'])], cover, profile, { omitted })).toEqual([]);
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
