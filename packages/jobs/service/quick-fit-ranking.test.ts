import { expect, test } from 'bun:test';

import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as Fit from '@repo/jobs/service/fit';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as FitTechnologies from '@repo/jobs/service/fit-technologies';
import * as Triage from '@repo/jobs/service/triage';
import type { DecisionResult } from '@repo/model/service/decision-model';

const stamp = '2026-12-01T00:00:00.000Z';
const at = new Date('2026-12-27T12:00:00.000Z');
const sweTargets = new Set<Triage.JobFamily>(['software_engineering']);

function sweDecision(alignment = 0.95, confidence = 0.94): DecisionResult {
  return {
    model: 'multilingual',
    usage: { inputTokens: 20, outputTokens: 0 },
    answers: {
      job_family: {
        type: 'choice',
        choice: 'software_engineering',
        probabilities: { software_engineering: alignment, other: 1 - alignment },
        confidence,
        answerConfidence: confidence,
      },
    },
  };
}

const makeTech = (projectId: string, key: string, name: string): ProjectTechnology => ({
  id: `${projectId}:${key}`,
  projectId,
  key,
  name,
  status: 'confirmed',
  source: 'owner',
  evidence: '',
  createdAt: stamp,
  updatedAt: stamp,
});

const makeFact = (id: string, projectId: string, text: string, tier: Fact['tier'] = ''): Fact => ({
  id,
  projectId,
  text,
  tier,
  private: false,
  createdAt: stamp,
  updatedAt: stamp,
});

const makeProject = (id: string, roleId: string, name: string, active = false): Project => ({
  id,
  roleId,
  name,
  context: '',
  action: '',
  result: '',
  learning: '',
  active,
  private: false,
  createdAt: stamp,
  updatedAt: stamp,
});

function buildFrontendBank(options?: {
  readonly principalTitle?: boolean;
  readonly careerStart?: string;
}): BankRecords {
  const roles: Role[] = [
    {
      id: 'role-1',
      kind: 'job',
      employer: 'Quillfeather Systems',
      title: options?.principalTitle ? 'Principal Frontend Engineer' : 'Staff Frontend Engineer',
      start: '2022-01',
      end: '',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
    {
      id: 'role-2',
      kind: 'job',
      employer: 'Brindlewood Labs',
      title: 'Senior Software Engineer',
      start: options?.careerStart ?? '2018-01',
      end: '2021-12',
      private: false,
      createdAt: stamp,
      updatedAt: stamp,
    },
  ];
  return {
    roles,
    projects: [
      makeProject('p-platform', 'role-1', 'Web Platform', true),
      makeProject('p-data', 'role-1', 'Client Data Layer', true),
      makeProject('p-mono', 'role-2', 'Frontend Monorepo'),
    ],
    facts: [
      makeFact(
        'f-ts-1',
        'p-platform',
        'Architected the React and TypeScript web platform serving 450,000 monthly users.',
        'architecture',
      ),
      makeFact(
        'f-ts-2',
        'p-data',
        'Cut page load latency by 42% across TypeScript and React views with TanStack Query.',
        'impact',
      ),
      makeFact(
        'f-pw-1',
        'p-data',
        'Built Playwright end-to-end test suite covering 140 checkout flows in TypeScript.',
        'implementation',
      ),
      makeFact(
        'f-turbo-1',
        'p-mono',
        'Shipped Turborepo monorepo pipeline across 18 React and TypeScript packages.',
        'implementation',
      ),
      // Python mentioned 7 times across 3 projects without substantive proficiency evidence.
      makeFact(
        'f-py-1',
        'p-platform',
        'Wrote a one-off Python helper script to export CSV tables.',
      ),
      makeFact('f-py-2', 'p-platform', 'Used basic Python scripting during an onboarding check.'),
      makeFact('f-py-3', 'p-platform', 'Mentioned Python tooling in migration documentation.'),
      makeFact('f-py-4', 'p-data', 'Interfaced with Python analytics jobs owned by another team.'),
      makeFact(
        'f-py-5',
        'p-data',
        'Collaborated with Python backend engineers on schema payloads.',
      ),
      makeFact('f-py-6', 'p-mono', 'Ran a small Python glue script for release checksums.'),
      makeFact('f-py-7', 'p-mono', 'Exposure to Python build helpers in CI.'),
    ],
    technologies: [
      makeTech('p-platform', 'typescript', 'TypeScript'),
      makeTech('p-data', 'typescript', 'TypeScript'),
      makeTech('p-mono', 'typescript', 'TypeScript'),
      makeTech('p-platform', 'react', 'React'),
      makeTech('p-data', 'react', 'React'),
      makeTech('p-mono', 'react', 'React'),
      makeTech('p-data', 'playwright', 'Playwright'),
      makeTech('p-data', 'tanstackquery', 'TanStack Query'),
      makeTech('p-mono', 'turborepo', 'Turborepo'),
      makeTech('p-platform', 'python', 'Python'),
      makeTech('p-data', 'python', 'Python'),
      makeTech('p-mono', 'python', 'Python'),
    ],
  };
}

test('Python mentioned 7x without proficiency evidence + Datadog 0 never scores 9/Apply for a Python+Datadog Principal role', () => {
  const principalPosting = {
    title: 'Principal Software Engineer',
    posting: [
      'Requirements:',
      '- 12+ years of distributed systems experience',
      '- Strong proficiency in Python',
      '- Production Datadog monitoring and load-testing experience',
    ].join('\n'),
  };

  // Even with a Principal title and 14 years of career tenure, mention-only Python +
  // missing Datadog must stay capped and never reach 9 or Apply.
  const seniorEnoughBank = buildFrontendBank({ principalTitle: true, careerStart: '2012-01' });
  const verdict = Triage.evaluateTriage(
    sweDecision(0.96, 0.95),
    sweTargets,
    principalPosting,
    seniorEnoughBank,
    at,
  );
  expect(verdict.score).toBeLessThanOrEqual(6);
  expect(verdict.score).toBe(5);
  expect(verdict.recommendation).not.toBe('Apply');
  expect(verdict.recommendation).toBe('Maybe');
  expect(verdict.skills).toEqual([
    {
      name: 'Python',
      status: 'unclear',
      factIds: [],
      projectIds: ['p-data', 'p-platform', 'p-mono'],
    },
    { name: 'Datadog', status: 'missing', factIds: [], projectIds: [] },
  ]);
  expect(verdict.qualifications).toEqual([
    {
      kind: 'required',
      text: '12+ years of distributed systems experience',
      status: 'unclear',
      factIds: [],
    },
    { kind: 'required', text: 'Strong proficiency in Python', status: 'unclear', factIds: [] },
    {
      kind: 'required',
      text: 'Production Datadog monitoring and load-testing experience',
      status: 'missing',
      factIds: [],
    },
  ]);
  expect(verdict.gaps.some((gap) => gap.includes('Datadog'))).toBe(true);
  expect(verdict.gaps.some((gap) => gap.includes('Python'))).toBe(true);

  // With 8 years and Staff title, 12+ years is also missing (> half required missing => cap 4 / Skip).
  const underVerdict = Triage.evaluateTriage(
    sweDecision(0.96, 0.95),
    sweTargets,
    principalPosting,
    buildFrontendBank(),
    at,
  );
  expect(underVerdict.score).toBeLessThanOrEqual(4);
  expect(underVerdict.recommendation).toBe('Skip');

  // Adding even more mention-only Python projects must not raise the quick score.
  const extraMentionBank: BankRecords = {
    ...seniorEnoughBank,
    projects: [
      ...seniorEnoughBank.projects,
      makeProject('p-extra-1', 'role-1', 'Extra One'),
      makeProject('p-extra-2', 'role-1', 'Extra Two'),
    ],
    technologies: [
      ...seniorEnoughBank.technologies,
      makeTech('p-extra-1', 'python', 'Python'),
      makeTech('p-extra-2', 'python', 'Python'),
    ],
  };
  const withMoreMentions = Triage.evaluateTriage(
    sweDecision(0.96, 0.95),
    sweTargets,
    principalPosting,
    extraMentionBank,
    at,
  );
  expect(withMoreMentions.score).toBe(verdict.score);
  expect(withMoreMentions.recommendation).not.toBe('Apply');
});

test('a genuinely deep React/TypeScript match still scores high in quick and deep evaluation', () => {
  const bank = buildFrontendBank();
  const frontendPosting = {
    title: 'Staff Frontend Engineer',
    posting: [
      'Requirements:',
      '- Deep expertise in TypeScript and React',
      '- Experience with Playwright, TanStack Query, and Turborepo',
      'Nice to have:',
      '- Experience with Storybook',
    ].join('\n'),
  };

  const quick = Triage.evaluateTriage(
    sweDecision(0.96, 0.94),
    sweTargets,
    frontendPosting,
    bank,
    at,
  );
  expect(quick.score).toBe(8);
  expect(quick.recommendation).toBe('Maybe');
  expect(quick.qualifications).toEqual([
    {
      kind: 'required',
      text: 'Deep expertise in TypeScript and React',
      status: 'found',
      factIds: ['f-ts-2', 'f-pw-1', 'f-ts-1'],
    },
    {
      kind: 'required',
      text: 'Experience with Playwright, TanStack Query, and Turborepo',
      status: 'found',
      factIds: ['f-pw-1', 'f-ts-2', 'f-turbo-1'],
    },
    {
      kind: 'preferred',
      text: 'Experience with Storybook',
      status: 'missing',
      factIds: [],
    },
  ]);
  expect(quick.skills.find((item) => item.name === 'TypeScript')?.status).toBe('found');
  expect(quick.skills.find((item) => item.name === 'React')?.status).toBe('found');
  expect(quick.skills.find((item) => item.name === 'Storybook')?.status).toBe('missing');

  // Deep checkedFit verifies required qualifications and preserves high 9 / Apply / Grade B.
  const prompt = Fit.bankPromptOf(bank, Preferences.noPreferences);
  const tsFact = [...prompt.factIdOf.entries()].find(([, id]) => id === 'f-ts-1')?.[0] ?? 'F1';
  const pwFact = [...prompt.factIdOf.entries()].find(([, id]) => id === 'f-pw-1')?.[0] ?? 'F2';
  const deep = Fit.checkedFit(
    {
      score: 9,
      recommendation: 'Apply',
      summary: 'Your React and TypeScript work directly fits this role.',
      strengths: [
        {
          text: 'Architected the React and TypeScript web platform serving 450,000 monthly users.',
          facts: [tsFact],
        },
      ],
      gaps: [{ text: 'Storybook is listed as nice to have.', kind: 'skill' }],
      qualifications: [
        {
          text: 'Deep expertise in TypeScript and React',
          kind: 'required',
          status: 'found',
          facts: [tsFact],
        },
        {
          text: 'Experience with Playwright, TanStack Query, and Turborepo',
          kind: 'required',
          status: 'found',
          facts: [pwFact],
        },
        {
          text: 'Experience with Storybook',
          kind: 'preferred',
          status: 'missing',
          facts: [],
        },
      ],
      duties: [],
      skills: [],
      technologies: [],
      promptAlerts: [],
    },
    prompt,
    frontendPosting.posting,
    quick.technologies,
  );
  expect(deep.score).toBe(9);
  expect(deep.recommendation).toBe('Apply');
  expect(deep.grade).toBe('B');
});

test('missing required qualification caps score and blocks Apply, and recency/checkedSummary distinguish depth', () => {
  const bank = buildFrontendBank();
  const postingWithRequiredGap = {
    title: 'Staff Frontend Engineer',
    posting: [
      'Requirements:',
      '- Deep expertise in TypeScript and React',
      '- Experience with Playwright, TanStack Query, and Turborepo',
      '- Production Kubernetes cluster operations',
    ].join('\n'),
  };

  // 1 of 3 required missing => capped at 6 in quick scan, never Apply.
  const quickCapped = Triage.evaluateTriage(
    sweDecision(0.96, 0.94),
    sweTargets,
    postingWithRequiredGap,
    bank,
    at,
  );
  expect(quickCapped.score).toBeLessThanOrEqual(6);
  expect(quickCapped.recommendation).toBe('Maybe');

  // Deep checkedFit enforces the same cap and downgrades Apply -> Maybe.
  const prompt = Fit.bankPromptOf(bank, Preferences.noPreferences);
  const tsFact = [...prompt.factIdOf.entries()].find(([, id]) => id === 'f-ts-1')?.[0] ?? 'F1';
  const pwFact = [...prompt.factIdOf.entries()].find(([, id]) => id === 'f-pw-1')?.[0] ?? 'F2';
  const deepCapped = Fit.checkedFit(
    {
      score: 9,
      recommendation: 'Apply',
      summary: 'Strong frontend stack, missing Kubernetes.',
      strengths: [
        {
          text: 'Architected the React and TypeScript web platform serving 450,000 monthly users.',
          facts: [tsFact],
        },
      ],
      gaps: [{ text: 'Missing Kubernetes operations experience.', kind: 'skill' }],
      qualifications: [
        {
          text: 'Deep expertise in TypeScript and React',
          kind: 'required',
          status: 'found',
          facts: [tsFact],
        },
        {
          text: 'Experience with Playwright, TanStack Query, and Turborepo',
          kind: 'required',
          status: 'found',
          facts: [pwFact],
        },
        {
          text: 'Production Kubernetes cluster operations',
          kind: 'required',
          status: 'missing',
          facts: [],
        },
      ],
      duties: [],
      skills: [],
      technologies: [],
      promptAlerts: [],
    },
    prompt,
    postingWithRequiredGap.posting,
    quickCapped.technologies,
  );
  expect(deepCapped.score).toBe(6);
  expect(deepCapped.recommendation).toBe('Maybe');

  // Stale experience (> 3 years ago) cannot qualify as 'deep' proficiency.
  const staleBank: BankRecords = {
    roles: [
      {
        id: 'old-role',
        kind: 'job',
        employer: 'OldCo',
        title: 'Senior Engineer',
        start: '2016-01',
        end: '2020-01',
        private: false,
        createdAt: stamp,
        updatedAt: stamp,
      },
    ],
    projects: [makeProject('old-p', 'old-role', 'Legacy API')],
    facts: [
      makeFact(
        'old-f1',
        'old-p',
        'Architected Python API platform serving 50,000 daily requests.',
        'architecture',
      ),
      makeFact('old-f2', 'old-p', 'Reduced Python API latency by 30%.', 'impact'),
    ],
    technologies: [makeTech('old-p', 'python', 'Python')],
  };
  const [stalePython] = FitTechnologies.technologyEvidenceOf(
    [{ key: 'python', name: 'Python', count: 1, projectIds: ['old-p'] }],
    staleBank,
    at,
  );
  expect(stalePython?.level).toBe('working');
  expect(stalePython?.recentProjectCount).toBe(0);

  // checkedSummaryOf contrasts legacy empty quick rows, preliminary quick rows, and deep rows.
  const legacyQuick = FitChecks.checkedSummaryOf({
    depth: 'quick',
    confidence: 91,
    recommendation: 'Apply',
    grade: '',
    qualifications: [],
    skills: [],
    strengths: [],
    level: '',
  });
  expect(legacyQuick.qualificationChecks).toBe('none');
  expect(legacyQuick.basis).toEqual(['job-family']);

  const preliminaryQuick = FitChecks.checkedSummaryOf({
    depth: 'quick',
    confidence: 94,
    recommendation: 'Maybe',
    grade: '',
    qualifications: quickCapped.qualifications,
    skills: quickCapped.skills,
    strengths: [],
    level: 'match',
  });
  expect(preliminaryQuick.qualificationChecks).toBe('preliminary');
  expect(preliminaryQuick.requiredMissing).toBe(1);
  expect(preliminaryQuick.capped).toBe(true);
});
