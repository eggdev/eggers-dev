import { expect, test } from 'bun:test';

import type { Role } from '@repo/bank/contract/bank';
import type { BankTree } from '@repo/bank/contract/tree';
import type { Fit, Job } from '@repo/jobs/contract/jobs';

import { applyAnswer, projectNext, roleNamed, turnsOf } from '@/lib/studio/home-chat';
import { jobsOf } from '@/lib/studio/home-jobs';

const at = '2026-11-21T12:00:00.000Z';
const role: Role = {
  id: 'role-a',
  employer: 'Quillfeather Systems',
  title: 'Staff engineer',
  start: '2022-03',
  end: '',
  private: false,
  createdAt: at,
  updatedAt: at,
};
const bank: BankTree = { roles: [{ role, projects: [] }], outside: [] };

const job = (id: string, fields: Partial<Job>): Job => ({
  id,
  company: 'Harbor Labs',
  title: 'Engineer',
  place: '',
  posting: '',
  url: '',
  source: 'typed',
  postingKey: '',
  companyId: '',
  stage: 'Found',
  listed: true,
  readState: 'done',
  readProblem: '',
  foundAt: at,
  updatedAt: at,
  ...fields,
});
const rating = (id: string, fields: Partial<Fit>): Fit => ({
  id,
  state: 'rated',
  problem: '',
  score: 8,
  recommendation: 'Apply',
  summary: '',
  strengths: [],
  gaps: [],
  bankVersion: '',
  requestedAt: at,
  ratedAt: at,
  ...fields,
});

test('"Add a project" asks for the name, then Context, Action, Result and Learning, then saves all four parts under the role', () => {
  let flow: Parameters<typeof projectNext>[0] = {
    kind: 'project',
    role: bank.roles[0] ?? null,
    step: 'name',
    answers: {},
  };
  const asked: Array<string> = [];
  const said = [
    'Payments queue',
    'Night failures',
    'Moved to a queue',
    'Failures fell',
    'Queues help',
  ];
  let saved: unknown;
  for (const text of said) {
    const step = projectNext(flow, text);
    if (step.kind === 'ask') {
      asked.push(step.question);
      const { flow: next } = step;
      if (next.kind !== 'project') {
        throw new Error('The flow should stay in the project.');
      }
      flow = next;
    } else if (step.kind === 'save') {
      ({ project: saved } = step);
      expect(step.flow).toEqual({ kind: 'talk' });
    }
  }
  expect(asked.map((question) => question.split(':')[0])).toEqual([
    'Context',
    'Action',
    'Result',
    'Learning',
  ]);
  expect(saved).toEqual({
    roleId: 'role-a',
    name: 'Payments queue',
    context: 'Night failures',
    action: 'Moved to a queue',
    result: 'Failures fell',
    learning: 'Queues help',
  });
});

test('a role is named by whole words of its employer or its whole title; "none" is no role, and an unknown name is none of them', () => {
  expect(roleNamed(bank, 'Quillfeather')?.role.id).toBe('role-a');
  expect(roleNamed(bank, 'It was at quillfeather systems')?.role.id).toBe('role-a');
  expect(roleNamed(bank, 'staff engineer')?.role.id).toBe('role-a');
  expect(roleNamed(bank, 'none')).toBe(null);
  expect(roleNamed(bank, 'Quill')).toBeUndefined();
  expect(roleNamed(bank, 'Harbor Labs')).toBeUndefined();
});

test('the earlier turns pair each message of the owner with its reply, and skip a reply that failed', () => {
  expect(
    turnsOf([
      { id: 0, from: 'you', text: 'Hi' },
      { id: 1, from: 'app', text: 'Hello.', points: ['Added to X: a fact'] },
      { id: 2, from: 'you', text: 'Again' },
      { id: 3, from: 'app', text: 'Busy.', state: 'failed' },
    ]),
  ).toEqual([{ said: 'Hi', answer: 'Hello.\nAdded to X: a fact' }]);
});

test('the jobs for the model are the newest first, with -1 for a job with no rating', () => {
  expect(
    jobsOf(
      [job('a', { foundAt: '2026-11-01T00:00:00.000Z' }), job('b', { title: 'Lead' })],
      new Map([['a', rating('a', { score: 6 })]]),
    ),
  ).toEqual([
    { title: 'Lead', company: 'Harbor Labs', stage: 'Found', score: -1 },
    { title: 'Engineer', company: 'Harbor Labs', stage: 'Found', score: 6 },
  ]);
});

const answer = {
  reply: 'Done.',
  add: [
    { projectId: 'p1', projectName: 'Payments queue', text: 'Cut latency to 40 ms.' },
    { projectId: 'p2', projectName: 'Gone project', text: 'A fact.' },
  ],
  correct: [
    {
      factId: 'f1',
      projectName: 'Payments queue',
      before: 'Failures fell.',
      text: 'Failures fell to 0.6%.',
    },
  ],
};

test('the saving path runs the bank commands, and lists only what the bank took, with the old and the new text of a correction', () => {
  const added: Array<unknown> = [];
  const fixed: Array<unknown> = [];
  const points = applyAnswer(answer, {
    // The bank takes a fact of a project it holds, and refuses one of a project that is gone.
    add: (fact) => (fact.projectId === 'p1' ? added.push(fact) : undefined),
    fix: (fact) => fixed.push(fact),
  });
  expect(added).toEqual([{ projectId: 'p1', text: 'Cut latency to 40 ms.' }]);
  expect(fixed).toEqual([{ id: 'f1', text: 'Failures fell to 0.6%.' }]);
  expect(points).toEqual([
    'Added to Payments queue: Cut latency to 40 ms.',
    'Could not add to Gone project: A fact.',
    'Corrected in Payments queue: "Failures fell." is now "Failures fell to 0.6%."',
  ]);
});

test('first-fact-added: the reply of the first message that adds a fact lists that fact', () => {
  const points = applyAnswer(
    { reply: 'Noted.', add: answer.add.slice(0, 1), correct: [] },
    { add: () => ({ id: 'new' }), fix: () => ({ id: 'fixed' }) },
  );
  expect(points).toEqual(['Added to Payments queue: Cut latency to 40 ms.']);
});

test('a part of a project past its limit is asked again, not cut', () => {
  const flow = { kind: 'project', role: null, step: 'name', answers: {} } as const;
  const step = projectNext(flow, 'x'.repeat(201));
  expect(step.kind).toBe('too-long');
  expect(step.flow).toBe(flow);
});
