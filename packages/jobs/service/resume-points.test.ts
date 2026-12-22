import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import type { FitPoint } from '@repo/jobs/contract/fit-checks';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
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
const grounding = ResumeGrounding.groundingOf({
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
const point = (factIds: string[]): FitPoint => ({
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
const cover = ResumeGrounding.groundingOf({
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
  ...globalThis.Array.from({ length: 23 }, (_, index) => ({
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

test('role budgets stop coveredLines from growing past a role ceiling or deleting an older role floor', () => {
  // Below 24 bullets, a role at ceiling replaces its own spare backfill instead of growing past ceiling.
  const budgets = [
    { parent: 'role:r-now', min: 1, max: 2, ceiling: 2 },
    { parent: 'role:r-old', min: 1, max: 1, ceiling: 1 },
  ];
  const current = [
    { part: 'Result' as const, text: 'Cut the queue backlog by 40 percent.', factIds: ['f-point'] },
    { part: 'Action' as const, text: 'Wrote the on-call guide.', factIds: ['f-fill'] },
    { part: 'Action' as const, text: 'Ran incident reviews.', factIds: ['f-open'] },
  ];
  const extraCover = ResumeGrounding.groundingOf({
    roles: [role('r-now', 'Quillfeather Systems'), role('r-old', 'Brindlewood Maps')],
    projects: [project('p-now', 'r-now'), project('p-old', 'r-old')],
    facts: [
      fact('f-point', 'p-now', 'Cut the queue backlog by 40 percent.'),
      fact('f-fill', 'p-now', 'Wrote the on-call guide.'),
      fact('f-extra', 'p-now', 'Built the billing export pipeline.'),
      fact('f-open', 'p-old', 'Ran incident reviews.'),
    ],
    technologies: [],
    profile,
  });
  const replaced = coveredLines(
    current,
    [point(['f-point']), point(['f-extra'])],
    extraCover,
    profile,
    { backfill: new Set(['f-fill']), budgets },
  );
  expect(
    replaced.filter((line) => extraCover.parentsOf(line.factIds).has('role:r-now')),
  ).toHaveLength(2);
  expect(replaced.map((line) => line.factIds)).toEqual([['f-point'], ['f-open'], ['f-extra']]);
  // Without a spare backfill in that role, the point stays open instead of overflowing ceiling.
  const capped = coveredLines(
    current,
    [point(['f-point']), point(['f-extra'])],
    extraCover,
    profile,
    { budgets },
  );
  expect(capped).toEqual(current);

  // At 24 bullets, replacement never deletes an older role's sole bullet even when marked backfill.
  const atCap = [
    { part: 'Result' as const, text: 'Cut the queue backlog by 40 percent.', factIds: ['f-point'] },
    ...globalThis.Array.from({ length: 22 }, (_, index) => ({
      part: 'Action' as const,
      text: `Wrote the on-call guide, part ${String(index + 1)}.`,
      factIds: ['f-fill'],
    })),
    { part: 'Action' as const, text: 'Ran incident reviews.', factIds: ['f-open'] },
  ];
  const preserved = coveredLines(
    atCap,
    [point(['f-point']), point(['f-extra'])],
    extraCover,
    profile,
    {
      backfill: new Set(['f-open', 'f-fill']),
      budgets: [
        { parent: 'role:r-now', min: 1, max: 23, ceiling: 23 },
        { parent: 'role:r-old', min: 1, max: 1, ceiling: 1 },
      ],
    },
  );
  expect(preserved).toHaveLength(24);
  expect(preserved.some((line) => line.factIds.includes('f-open'))).toBe(true);
  expect(preserved.some((line) => line.factIds.includes('f-extra'))).toBe(true);

  // Six primary roles at min=4 (24 bullets): same-role replacement succeeds because that role stays at 4.
  const sixIds = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'];
  const sixGrounding = ResumeGrounding.groundingOf({
    roles: sixIds.map((id) => role(id, `Co ${id}`)),
    projects: sixIds.map((id) => project(`p-${id}`, id)),
    facts: [
      ...sixIds.flatMap((id) => [
        fact(`${id}-a`, `p-${id}`, `Owned core service ${id}.`),
        fact(`${id}-b`, `p-${id}`, `Ran deploys ${id}.`),
        fact(`${id}-c`, `p-${id}`, `Updated scripts ${id}.`),
        fact(`${id}-d`, `p-${id}`, `Maintained docs ${id}.`),
      ]),
      fact('r0-point', 'p-r0', 'Built A/B testing with Amplitude.'),
    ],
    technologies: [],
    profile,
  });
  const sixLines = sixIds.flatMap((id) => [
    { part: 'Action' as const, text: `Owned core service ${id}.`, factIds: [`${id}-a`] },
    { part: 'Action' as const, text: `Ran deploys ${id}.`, factIds: [`${id}-b`] },
    { part: 'Action' as const, text: `Updated scripts ${id}.`, factIds: [`${id}-c`] },
    { part: 'Action' as const, text: `Maintained docs ${id}.`, factIds: [`${id}-d`] },
  ]);
  const sixReplaced = coveredLines(sixLines, [point(['r0-point'])], sixGrounding, profile, {
    backfill: new Set(['r0-c', 'r0-d']),
    budgets: sixIds.map((id) => ({ parent: `role:${id}`, min: 4, max: 5, ceiling: 5 })),
  });
  expect(sixReplaced).toHaveLength(24);
  expect(sixReplaced.some((line) => line.factIds.includes('r0-point'))).toBe(true);
  expect(
    sixReplaced.filter((line) => sixGrounding.parentsOf(line.factIds).has('role:r0')),
  ).toHaveLength(4);

  // When a point has two candidate facts and the stronger one's role has no spare, repair uses the second candidate's feasible role.
  const twoCandidateGrounding = ResumeGrounding.groundingOf({
    roles: sixIds.map((id) => role(id, `Co ${id}`)),
    projects: sixIds.map((id) => project(`p-${id}`, id)),
    facts: [
      ...sixIds.flatMap((id) => [
        fact(`${id}-a`, `p-${id}`, `Owned core service ${id}.`),
        fact(`${id}-b`, `p-${id}`, `Ran deploys ${id}.`),
        fact(`${id}-c`, `p-${id}`, `Updated scripts ${id}.`),
        fact(`${id}-d`, `p-${id}`, `Maintained docs ${id}.`),
      ]),
      fact('r1-strong', 'p-r1', 'Ran 50 A/B experiments with Amplitude.'),
      fact('r0-second', 'p-r0', 'Built A/B testing with LaunchDarkly.'),
    ],
    technologies: [],
    profile,
  });
  const fallbackCandidate = coveredLines(
    sixLines,
    [point(['r1-strong', 'r0-second'])],
    twoCandidateGrounding,
    profile,
    {
      backfill: new Set(['r0-d']),
      budgets: sixIds.map((id) => ({ parent: `role:${id}`, min: 4, max: 5, ceiling: 5 })),
    },
  );
  expect(fallbackCandidate).toHaveLength(24);
  expect(fallbackCandidate.some((line) => line.factIds.includes('r0-second'))).toBe(true);
});

test('slotPeers replaces a refused fallback line from the same slot in place at a role ceiling or cap instead of duplicating the project', () => {
  const peerGrounding = ResumeGrounding.groundingOf({
    roles: [role('r1', 'Quillfeather Systems')],
    projects: [project('p-lake', 'r1')],
    facts: [
      fact('f-top', 'p-lake', 'Built the data lake ingestion pipeline for analytics.'),
      fact('f-point', 'p-lake', 'Indexed data lake tables for low-latency reporting.'),
      fact('f-other', 'p-lake', 'Maintained nightly schema snapshots.'),
    ],
    technologies: [],
    profile,
  });
  const refusedLine = {
    part: 'Action' as const,
    text: 'Built the data lake ingestion pipeline for analytics.',
    factIds: ['f-top'],
    refused: { text: 'Bad draft', reason: 'Unsupported claim.' },
  };
  const otherLine = {
    part: 'Action' as const,
    text: 'Maintained nightly schema snapshots.',
    factIds: ['f-other'],
  };
  const ceiling = [{ parent: 'role:r1', min: 2, max: 2, ceiling: 2 }];
  const replaced = coveredLines(
    [refusedLine, otherLine],
    [point(['f-point'])],
    peerGrounding,
    profile,
    { budgets: ceiling, slotPeers: [['f-top', 'f-point']] },
  );
  expect(replaced.map((line) => line.factIds)).toEqual([['f-point'], ['f-other']]);
  expect(replaced[0]?.refused).toBeUndefined();

  // At the 24-bullet cap with a spare backfill line, replace the refused same-slot line in place instead of duplicating.
  const atCap = [
    refusedLine,
    ...globalThis.Array.from({ length: 23 }, (_, i) => ({
      part: 'Action' as const,
      text: `Maintained nightly schema snapshots ${String(i)}.`,
      factIds: ['f-other'],
    })),
  ];
  const capReplaced = coveredLines(atCap, [point(['f-point'])], peerGrounding, profile, {
    backfill: new Set(['f-other']),
    slotPeers: [['f-top', 'f-point']],
  });
  expect(capReplaced).toHaveLength(24);
  expect(capReplaced[0]?.factIds).toEqual(['f-point']);
  expect(capReplaced.filter((line) => line.factIds.includes('f-other'))).toHaveLength(23);

  // If the refused line is itself the sole answer to another backed point, leave it alone instead of dropping that point.
  const soleAnswer = coveredLines(
    [refusedLine, otherLine],
    [point(['f-top']), point(['f-point'])],
    peerGrounding,
    profile,
    { budgets: ceiling, slotPeers: [['f-top', 'f-point']] },
  );
  expect(soleAnswer.map((line) => line.factIds)).toEqual([['f-top'], ['f-other']]);
});
