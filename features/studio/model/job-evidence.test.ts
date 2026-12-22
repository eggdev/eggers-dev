import { expect, test } from 'bun:test';

import * as Evidence from '@features/studio/model/job-evidence';
import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import * as Interview from '@repo/jobs/contract/interview-prep';
import * as Grounding from '@repo/jobs/contract/interview-prep-grounding';
import type { Fit, Job } from '@repo/jobs/contract/jobs';

const now = '2026-12-22T00:00:00.000Z';

const role: Role = {
  id: 'role-1',
  employer: 'Acme',
  title: 'Staff Engineer',
  start: '2022-01',
  end: '',
  private: false,
  createdAt: now,
  updatedAt: now,
};

const project: Project = {
  id: 'proj-1',
  roleId: 'role-1',
  name: 'Search Index',
  context: 'Slow queries',
  action: 'Added FTS5',
  result: 'Cut latency by 90%',
  learning: 'Measure query plans before tuning indexes.',
  private: false,
  createdAt: now,
  updatedAt: now,
};

const fact: Fact = {
  id: 'fact-1',
  projectId: 'proj-1',
  text: 'Reduced search p99 latency by 90% using SQLite FTS5.',
  private: false,
  createdAt: now,
  updatedAt: now,
};

const job: Job = {
  id: 'job-1',
  company: 'Beta',
  title: 'Principal Engineer',
  place: 'Remote',
  posting: 'Build fast search systems.',
  url: 'https://beta.example/jobs/1',
  source: 'typed',
  postingKey: '',
  companyId: '',
  stage: 'Interviewing',
  listed: true,
  readState: 'done',
  readProblem: '',
  foundAt: now,
  updatedAt: now,
};

const fit: Fit = {
  id: 'job-1',
  state: 'rated',
  problem: '',
  score: 9,
  recommendation: 'Apply',
  summary: 'Strong search fit.',
  strengths: [
    { text: 'Built fast search', factIds: ['fact-1'] },
    { text: 'Ghost strength', factIds: ['deleted-fact'] },
  ],
  gaps: [],
  bankVersion: '1.1.1.0:old',
  requestedAt: now,
  ratedAt: now,
};

test('citedStrengths drops strengths whose cited facts were removed and cites live bank text', () => {
  expect(Evidence.citedStrengths(fit, [fact])).toEqual([
    { text: 'Built fast search', cited: [fact] },
  ]);
  expect(Evidence.citedStrengths(fit, [])).toEqual([]);
});

test('supportStateOf distinguishes supported, removed, and changed evidence', () => {
  const grounding = Evidence.prepGroundingOf(job, fit, {
    roles: [role],
    projects: [project],
    facts: [fact],
    technologies: [
      {
        id: 'proj-1:sqlite',
        projectId: 'proj-1',
        key: 'sqlite',
        name: 'SQLite',
        status: 'confirmed',
        source: 'owner',
        evidence: '',
        createdAt: now,
        updatedAt: now,
      },
    ],
  });
  const basis = Grounding.evidenceBasisOf(['fact-1'], grounding.bank);
  expect(
    Evidence.supportStateOf(
      'Reduced search p99 latency by 90% using SQLite FTS5.',
      ['fact-1'],
      basis,
      grounding,
    ),
  ).toBe('supported');
  expect(Evidence.supportStateOf('Old answer', ['missing-fact'], basis, grounding)).toBe('removed');
  const editedGrounding = Evidence.prepGroundingOf(job, fit, {
    roles: [role],
    projects: [project],
    facts: [{ ...fact, text: 'Built batch pipelines in Python.' }],
    technologies: [],
  });
  expect(
    Evidence.supportStateOf(
      'Reduced search p99 latency by 90% using SQLite FTS5.',
      ['fact-1'],
      basis,
      editedGrounding,
    ),
  ).toBe('changed');
});

test('prep helpers compute stalled runs and button labels matching main', () => {
  expect(Evidence.prepButtonLabel(false, false)).toBe('Prepare for interview');
  expect(Evidence.prepButtonLabel(false, true)).toBe('Regenerate interview prep');
  expect(Evidence.prepButtonLabel(true, false)).toBe('Prepare around alert');
  expect(Evidence.prepButtonLabel(true, true)).toBe('Regenerate around alert');
  const writing = {
    id: 'job-1',
    state: 'writing' as const,
    problem: '' as const,
    roleProblems: [],
    questions: [],
    hiringManagerNote: '',
    hiringManagerFactIds: [],
    bankVersion: '1',
    updatedAt: now,
  };
  const start = Date.parse(now);
  expect(Evidence.isPrepStalled(writing, start + 1000)).toBe(false);
  expect(
    Evidence.isPrepStalled(writing, start + Interview.interviewPrepLimits.stoppedAfterMs),
  ).toBe(true);
});
