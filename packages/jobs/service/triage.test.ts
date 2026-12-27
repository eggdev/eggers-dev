import { expect, test } from 'bun:test';

import * as Preferences from '@repo/jobs/contract/preferences';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as Triage from '@repo/jobs/service/triage';
import type { DecisionResult } from '@repo/model/service/decision-model';

const now = new Date('2026-12-13T12:00:00.000Z');

const emptyBank: BankRecords = {
  roles: [],
  projects: [],
  facts: [],
  technologies: [],
};

const sampleBank: BankRecords = {
  roles: [
    {
      id: 'role-1',
      kind: 'job',
      employer: 'Acme',
      title: 'Senior Software Engineer',
      start: '2022-01',
      end: '',
      private: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'role-side',
      kind: 'side',
      employer: 'Indie',
      title: 'Creator',
      start: '2024-01',
      end: '',
      private: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  projects: [
    {
      id: 'proj-1',
      roleId: 'role-1',
      name: 'API',
      context: '',
      action: 'Built TypeScript services.',
      result: '',
      learning: '',
      private: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  facts: [
    {
      id: 'F1',
      projectId: 'proj-1',
      text: 'Built TypeScript workers.',
      source: 'owner',
      private: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  technologies: [
    {
      id: 'tech-1',
      projectId: 'proj-1',
      key: 'typescript',
      name: 'TypeScript',
      status: 'confirmed',
      source: 'owner',
      evidence: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'tech-2',
      projectId: 'proj-1',
      key: 'postgresql',
      name: 'PostgreSQL',
      status: 'confirmed',
      source: 'owner',
      evidence: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
};

function choiceResult(
  choice: string,
  probabilities: Readonly<globalThis.Record<string, number>>,
  answerConfidence = 0.9,
): DecisionResult {
  return {
    model: 'multilingual',
    usage: { inputTokens: 20, outputTokens: 0 },
    answers: {
      job_family: {
        type: 'choice',
        choice,
        probabilities,
        confidence: answerConfidence,
        answerConfidence,
      },
    },
  };
}

test('careerProfileOf returns null without career signals and builds deterministic profile versions', () => {
  expect(Triage.careerProfileOf(emptyBank, Preferences.noPreferences, null)).toBeNull();

  const career = Triage.careerProfileOf(
    sampleBank,
    { ...Preferences.noPreferences, titleWords: ['software engineer', 'platform engineer'] },
    { headline: 'Staff TypeScript & Distributed Systems Engineer', pitch: '' },
  );
  expect(career).not.toBeNull();
  expect(career?.state).toEqual({
    target_titles: 'software engineer, platform engineer',
    roles: 'Senior Software Engineer',
    headline: 'Staff TypeScript & Distributed Systems Engineer',
    technologies: 'PostgreSQL, TypeScript',
  });

  const changedTitle = Triage.careerProfileOf(
    sampleBank,
    { ...Preferences.noPreferences, titleWords: ['backend engineer'] },
    { headline: 'Staff TypeScript & Distributed Systems Engineer', pitch: '' },
  );
  expect(changedTitle?.version).not.toBe(career?.version);
});

test('postingStateOf keeps only job fields and postingContentHash detects edits', () => {
  const state = Triage.postingStateOf({
    title: '  Senior   Backend Engineer ',
    department: '',
    posting: 'Build APIs in TypeScript.',
  });
  expect(state).toEqual({
    title: 'Senior Backend Engineer',
    description: 'Build APIs in TypeScript.',
  });
  expect(state).not.toHaveProperty('department');
  expect(
    Triage.postingStateOf({
      title: 'Frontend Engineer',
      department: 'Product',
      posting: 'Build React UI.',
    }),
  ).toEqual({
    title: 'Frontend Engineer',
    description: 'Build React UI.',
  });
  expect(
    Triage.postingStateOf({
      title: 'Intern',
      department: 'Engineering',
      posting: '',
    }),
  ).toEqual({
    title: 'Intern',
    department: 'Engineering',
  });
  expect(Object.keys(Triage.triageQuestions['job_family']?.criteria ?? {})).toEqual([
    ...Triage.jobFamilies,
  ]);

  const hashA = Triage.postingContentHash({ title: 'Engineer', posting: 'TypeScript' });
  const hashB = Triage.postingContentHash({ title: 'Engineer', posting: 'TypeScript and Go' });
  expect(hashA).not.toBe(hashB);
});

test('targetFamiliesOf and evaluateTriage reject off-target postings and score aligned ones cleanly', () => {
  expect(
    Triage.targetFamiliesOf(choiceResult('other', { other: 0.95, software_engineering: 0.05 })),
  ).toBeNull();

  const targets = Triage.targetFamiliesOf(
    choiceResult('software_engineering', {
      software_engineering: 0.72,
      data_ml_ai: 0.24,
      other: 0.04,
    }),
  );
  expect(targets).toEqual(new Set(['software_engineering', 'data_ml_ai']));
  if (!targets) {
    throw new Error('Expected target families.');
  }

  const offTarget = Triage.evaluateTriage(
    choiceResult('admin_support_operations', {
      admin_support_operations: 0.99,
      software_engineering: 0,
    }),
    targets,
    { title: 'Office Assistant', posting: 'Manage schedules, visitors, and supplies.' },
    sampleBank,
    now,
  );
  expect(offTarget.keep).toBe(false);
  expect(offTarget.recommendation).toBe('Skip');

  const aligned = Triage.evaluateTriage(
    choiceResult('software_engineering', { software_engineering: 0.95 }, 0.91),
    targets,
    {
      title: 'Senior Software Engineer',
      posting: 'Build TypeScript and PostgreSQL services for our cloud platform.',
    },
    sampleBank,
    now,
  );
  expect(aligned.keep).toBe(true);
  expect(aligned.confidence).toBe(91);
  expect(aligned.score).toBe(6);
  expect(aligned.recommendation).toBe('Maybe');
  expect(aligned.summary).toContain('Quick screen (91% confidence)');
  expect(aligned.summary).toContain('1 of 2 listed technologies have proficiency evidence');
  expect(aligned.summary).toContain('capped at Maybe');
  expect(aligned.skills).toEqual([
    { name: 'TypeScript', status: 'found', factIds: ['F1'], projectIds: ['proj-1'] },
    { name: 'PostgreSQL', status: 'unclear', factIds: [], projectIds: ['proj-1'] },
  ]);

  const row = Triage.quickFitRowOf('org-1', 'job-1', aligned, 'v1', now);
  expect(row.depth).toBe('quick');
  expect(row.confidence).toBe(91);
  expect(row.state).toBe('rated');
  expect(row.skills).toEqual(aligned.skills);
});

test('careerProfileOf invalidates version on remote, payFloor, and pitch changes even when headline is set', () => {
  const basePrefs = { ...Preferences.noPreferences, titleWords: ['software engineer'] };
  const baseProfile = {
    headline: 'Staff Software Engineer',
    pitch: 'Distributed systems builder.',
  };
  const base = Triage.careerProfileOf(sampleBank, basePrefs, baseProfile);
  expect(base).not.toBeNull();
  expect(base?.state['pitch']).toBe('Distributed systems builder.');

  expect(Triage.careerProfileOf(sampleBank, basePrefs, baseProfile)?.version).toBe(base?.version);
  expect(
    Triage.careerProfileOf(sampleBank, { ...basePrefs, remote: true }, baseProfile)?.version,
  ).not.toBe(base?.version);
  expect(
    Triage.careerProfileOf(sampleBank, { ...basePrefs, payFloor: 200_000 }, baseProfile)?.version,
  ).not.toBe(base?.version);
  expect(
    Triage.careerProfileOf(sampleBank, basePrefs, {
      headline: 'Staff Software Engineer',
      pitch: 'ML infrastructure builder.',
    })?.version,
  ).not.toBe(base?.version);
});

test('evaluateTriage summarizes off-target family accurately and fails open on empty probabilities', () => {
  const targets = Triage.targetFamiliesOf(
    choiceResult('software_engineering', { software_engineering: 0.95, other: 0.05 }),
  );
  if (!targets) {
    throw new Error('Expected targets.');
  }

  const execAssistant = Triage.evaluateTriage(
    choiceResult(
      'admin_support_operations',
      { admin_support_operations: 0.9784, software_engineering: 0.0035 },
      0.98,
    ),
    targets,
    { title: 'Executive Assistant', posting: 'Manage executive calendar and travel logistics.' },
    sampleBank,
    now,
  );
  expect(execAssistant.keep).toBe(false);
  expect(execAssistant.recommendation).toBe('Skip');
  expect(execAssistant.family).toBe('admin_support_operations');
  expect(execAssistant.summary).toContain('administrative, support, or operations');
  expect(execAssistant.summary).not.toContain('aligns with software engineering');

  const incomplete = Triage.evaluateTriage(
    choiceResult('software_engineering', {}, 0.9),
    targets,
    { title: 'Software Engineer', posting: 'Build distributed services.' },
    sampleBank,
    now,
  );
  expect(incomplete.keep).toBe(true);
  expect(incomplete.recommendation).toBe('Maybe');

  const sweTargets = Triage.targetFamiliesOf(
    choiceResult('software_engineering', { software_engineering: 0.95, other: 0.05 }),
  );
  if (!sweTargets) {
    throw new Error('Expected SWE target set.');
  }
  const splitRejectA = Triage.evaluateTriage(
    choiceResult(
      'software_engineering',
      {
        software_engineering: 0.22,
        data_ml_ai: 0.2,
        product_design: 0.19,
        hardware_embedded_physical: 0.19,
        other: 0.2,
      },
      0.55,
    ),
    sweTargets,
    { title: 'Hybrid Program Lead', posting: 'Coordinate cross-functional roadmaps.' },
    sampleBank,
    now,
  );
  expect(splitRejectA.keep).toBe(false);
  expect(splitRejectA.family).not.toBe('software_engineering');
  expect(splitRejectA.family).toBe('data_ml_ai');
  expect(splitRejectA.summary).not.toContain('looks closer to software engineering');
  expect(splitRejectA.summary).toContain('weak alignment (22%)');

  const splitRejectB = Triage.evaluateTriage(
    choiceResult(
      'software_engineering',
      { software_engineering: 0.2, data_ml_ai: 0.18, other: 0.62 },
      0.62,
    ),
    sweTargets,
    { title: 'Compliance Analyst', posting: 'Manage statutory filings.' },
    sampleBank,
    now,
  );
  expect(splitRejectB.keep).toBe(false);
  expect(splitRejectB.family).toBe('other');
  expect(splitRejectB.summary).not.toContain('looks closer to software engineering');

  const tiedReject = Triage.evaluateTriage(
    choiceResult(
      'data_ml_ai',
      {
        software_engineering: 0.2,
        data_ml_ai: 0.2,
        product_design: 0.15,
        hardware_embedded_physical: 0.15,
        sales_marketing_recruiting: 0.15,
        admin_support_operations: 0.15,
      },
      0.5,
    ),
    sweTargets,
    { title: 'Technical Program Manager', posting: 'Coordinate cross-team launches.' },
    sampleBank,
    now,
  );
  expect(tiedReject.keep).toBe(false);
  expect(tiedReject.family).toBe('data_ml_ai');
  expect(tiedReject.summary).toContain('weak alignment (20%)');
  expect(tiedReject.summary).not.toContain('looks closer');
});
