import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import type { FitPoint } from '@repo/jobs/contract/fit-checks';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as ResumeBaseline from '@repo/jobs/service/resume-baseline';
import * as ResumePlan from '@repo/jobs/service/resume-plan';
import type { PlanBank } from '@repo/jobs/service/resume-plan';

const at = '2026-12-09T12:00:00.000Z';
const stamps = { private: false, createdAt: at, updatedAt: at };
const role = (id: string, start: string, end = '', fields: Partial<Role> = {}): Role => ({
  id,
  employer: id,
  title: 'Software Engineer',
  start,
  end,
  ...stamps,
  ...fields,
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
const fact = (id: string, projectId: string, text: string, fields: Partial<Fact> = {}): Fact => ({
  id,
  projectId,
  text,
  ...stamps,
  ...fields,
});
const found = (text: string, factIds: string[]): FitPoint => ({
  kind: 'required',
  text,
  status: 'found',
  factIds,
});

test('baselineFactKeys breaks anchor ties toward the general resume, and walk avoids repeating an already-chosen project in the same role', () => {
  const bank: PlanBank = {
    roles: [role('lv', '2024-10', '', { resumeRole: 'primary' })],
    projects: [
      project('p-a', 'lv'),
      project('p-b', 'lv'),
      project('p-c', 'lv'),
      project('p-d', 'lv'),
    ],
    facts: [
      fact('fa', 'p-a', 'Shipped billing portal for internal finance ops.', { tier: 'impact' }),
      fact('fb', 'p-b', 'Shipped inventory portal for warehouse leads.', { tier: 'impact' }),
      fact('fc', 'p-c', 'Shipped scheduling portal for field teams.', { tier: 'impact' }),
      fact('fd', 'p-d', 'Shipped dispatch console for regional drivers.', { tier: 'ops' }),
    ],
    technologies: [],
  };
  const pinned = ResumePlan.planResume(
    bank,
    {},
    [],
    '2026-12',
    new Set([ResumeBaseline.factKeyOf(['fc']), ResumeBaseline.factKeyOf(['fb'])]),
  );
  const pinnedAnchors = pinned.slots
    .filter((slot) => slot.reason === 'anchor')
    .flatMap((slot) => slot.factIds);
  expect(pinnedAnchors).toContain('fb');
  expect(pinnedAnchors).toContain('fc');

  // fa and fb hold revenue impact so they take both anchors; walk must choose unchosen p-c over repeated p-a.
  const bankWalk: PlanBank = {
    roles: [role('lv', '2024-10', '', { resumeRole: 'primary' })],
    projects: [project('p-a', 'lv'), project('p-b', 'lv'), project('p-c', 'lv')],
    facts: [
      fact('fa', 'p-a', 'Shipped billing portal generating $10K/mo revenue.', { tier: 'impact' }),
      fact('fa2', 'p-a', 'Built ledger sync queue for nightly closes.', { tier: 'impact' }),
      fact('fb', 'p-b', 'Shipped inventory portal generating $8K/mo revenue.', { tier: 'impact' }),
      fact('fc', 'p-c', 'Built ledger sync worker for retail stores.', { tier: 'ops' }),
    ],
    technologies: [],
  };
  const walked = ResumePlan.planResume(
    bankWalk,
    {},
    [found('Ledger sync', ['fa2', 'fc'])],
    '2026-12',
  );
  expect(
    walked.slots.filter((slot) => slot.reason === 'anchor').flatMap((slot) => slot.factIds),
  ).toEqual(['fa', 'fb']);
  expect(walked.slots.find((slot) => slot.reason === 'point')?.factIds).toEqual(['fc']);
});

test('baselineLinesOf skips non-ready resumes, summaries, refused, checking, stale, and trap-term lines', () => {
  const f1 = fact('f1', 'p1', 'Built billing queues for 100K users.');
  const f2 = fact('f2', 'p1', 'Maintained nightly batch exports.');
  const grounding = ResumeGrounding.groundingOf({
    roles: [role('r1', '2024-01')],
    projects: [project('p1', 'r1')],
    facts: [f1, f2],
    technologies: [],
    profile: { headline: '', pitch: '' },
  });
  const goodBasis = ResumeGrounding.basisOf(
    grounding.sourcesOf({ part: 'Action', factIds: ['f1'] }) ?? [],
  );
  const lines = [
    { part: 'Summary' as const, text: 'Summary line.', factIds: [], basis: 'sum' },
    { part: 'Action' as const, text: f1.text, factIds: ['f1'], basis: goodBasis },
    {
      part: 'Action' as const,
      text: f2.text,
      factIds: ['f2'],
      basis: 'stale-basis',
    },
  ];
  expect(ResumeBaseline.baselineLinesOf({ state: 'writing', lines }, grounding).size).toBe(0);
  expect([...ResumeBaseline.baselineLinesOf({ state: 'ready', lines }, grounding).keys()]).toEqual([
    'f1',
  ]);
  // "100K" is grounded in the source fact, so avoidTermProblem permits it.
  expect(ResumeBaseline.baselineLinesOf({ state: 'ready', lines }, grounding, ['100K']).size).toBe(
    1,
  );
  expect(
    ResumeBaseline.baselineLinesOf(
      {
        state: 'ready',
        lines: [
          {
            part: 'Action',
            text: 'Built cobalt-widget queues for 100K users.',
            factIds: ['f1'],
            basis: goodBasis,
          },
        ],
      },
      grounding,
      ['cobalt-widget'],
    ).size,
  ).toBe(0);
  expect(
    ResumeBaseline.baselineLinesOf(
      {
        state: 'ready',
        lines: [
          {
            part: 'Action',
            text: f1.text,
            factIds: ['f1'],
            basis: goodBasis,
            refused: { text: 'bad', reason: 'no' },
          },
          { part: 'Action', text: f2.text, factIds: ['f2'], basis: goodBasis, checking: true },
        ],
      },
      grounding,
    ).size,
  ).toBe(0);
});
