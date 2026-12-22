import { expect, test } from 'bun:test';

import * as ResumeClaims from '@repo/jobs/contract/resume-claims';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';

const at = '2026-12-01T00:00:00.000Z';
const stamps = { private: false, createdAt: at, updatedAt: at };

const roleA = {
  id: 'r-a',
  employer: 'Alpha Co',
  title: 'Director',
  start: '2022-01',
  end: '',
  ...stamps,
};
const roleB = {
  id: 'r-b',
  employer: 'Brown Labs',
  title: 'Engineer',
  start: '2019-01',
  end: '2021-12',
  ...stamps,
};
const sideRole = {
  id: 'r-side',
  kind: 'side' as const,
  employer: 'HoopStats',
  title: 'Founder',
  start: '2023-06',
  end: '',
  ...stamps,
};

const baseBank = {
  roles: [roleA, roleB, sideRole],
  projects: [
    {
      id: 'p-a',
      roleId: 'r-a',
      name: 'Core',
      context: '',
      action: '',
      result: '',
      learning: '',
      ...stamps,
    },
    {
      id: 'p-side',
      roleId: 'r-side',
      name: 'Live Feed',
      context: '',
      action: '',
      result: '',
      learning: '',
      ...stamps,
    },
  ],
  facts: [
    { id: 'f-a', projectId: 'p-a', text: 'Cut latency by 30%.', ...stamps },
    { id: 'f-side', projectId: 'p-side', text: 'Tracked live basketball games.', ...stamps },
  ],
  technologies: [
    {
      id: 'p-a:ts',
      projectId: 'p-a',
      key: 'typescript',
      name: 'TypeScript',
      source: 'owner' as const,
      status: 'confirmed' as const,
      evidence: '',
      createdAt: at,
      updatedAt: at,
    },
    {
      id: 'p-side:rust',
      projectId: 'p-side',
      key: 'rust',
      name: 'Rust',
      source: 'owner' as const,
      status: 'confirmed' as const,
      evidence: '',
      createdAt: at,
      updatedAt: at,
    },
  ],
  profile: { headline: 'Engineer', pitch: '' },
} as const;

test('swapping titles between two employers changes the summary basis and invalidates the old line', () => {
  const before = ResumeGrounding.groundingOf(baseBank);
  const sourcesBefore = before.sourcesOf({ part: 'Summary', factIds: [] }) ?? [];
  const line = {
    part: 'Summary' as const,
    text: 'Director at Alpha Co and Engineer at Brown Labs',
    factIds: [],
    basis: ResumeGrounding.basisOf(sourcesBefore),
  };
  expect(ResumeGrounding.groundedLine(line, before)).toBe(true);

  const swapped = ResumeGrounding.groundingOf({
    ...baseBank,
    roles: [{ ...roleA, title: 'Engineer' }, { ...roleB, title: 'Director' }, sideRole],
  });
  const sourcesAfter = swapped.sourcesOf({ part: 'Summary', factIds: [] }) ?? [];
  expect(ResumeGrounding.basisOf(sourcesAfter)).not.toBe(ResumeGrounding.basisOf(sourcesBefore));
  expect(ResumeGrounding.groundedLine(line, swapped)).toBe(false);
});

test('a summary citing a side project receives no employer job headers and refuses employer attribution', () => {
  const grounding = ResumeGrounding.groundingOf(baseBank);
  const sideSources = grounding.sourcesOf({ part: 'Summary', factIds: ['f-side'] }) ?? [];
  expect(sideSources.some((source) => source.startsWith('Job:'))).toBe(false);
  expect(sideSources.some((source) => source.includes('Alpha Co'))).toBe(false);
  expect(sideSources).toContain('Side project technologies (HoopStats): Rust');
  expect(
    ResumeClaims.claimProblem('Built HoopStats in Rust for live basketball games', sideSources),
  ).toBeNull();
  expect(ResumeClaims.claimProblem('Built HoopStats at Alpha Co in Rust', sideSources)).toBe(
    '“Alpha” is not in the facts behind this line.',
  );
});

test('a summary may state the career arc: the titles, employers and dates of the jobs it keeps, and their technologies', () => {
  const swim = {
    ...roleB,
    id: 'r-swim',
    employer: 'Otter Swim',
    resumeRole: 'omit' as const,
  };
  const career = ResumeGrounding.groundingOf({
    ...baseBank,
    roles: [{ ...roleA, standardTitle: 'Senior Software Engineer' }, roleB, swim],
    projects: [
      ...baseBank.projects,
      { ...baseBank.projects[0], id: 'p-b', roleId: 'r-b' },
      { ...baseBank.projects[0], id: 'p-swim', roleId: 'r-swim' },
    ],
    technologies: [
      ...baseBank.technologies,
      {
        ...baseBank.technologies[0],
        id: 'p-b:react',
        projectId: 'p-b',
        key: 'react',
        name: 'React',
      },
      {
        ...baseBank.technologies[0],
        id: 'p-swim:excel',
        projectId: 'p-swim',
        key: 'excel',
        name: 'Excel',
      },
    ],
    profile: { headline: 'Platform engineer', pitch: 'I keep queues fast.' },
  });
  const summary = career.sourcesOf({ part: 'Summary', factIds: [] }) ?? [];
  expect(summary).toEqual(
    expect.arrayContaining([
      'Job: Engineer at Brown Labs, jan 2019 to dec 2021',
      'Job technologies (Brown Labs): React',
    ]),
  );
  expect(summary.some((source) => /Otter Swim|Excel/u.test(source))).toBe(false);
  expect(career.sourcesOf({ part: 'Result', factIds: ['f-a'] })).not.toContain('Brown Labs');
  const said = 'Senior Software Engineer at Alpha Co since Jan 2019, building in React';
  expect(ResumeClaims.claimProblem(said, summary)).toBeNull();
  const invented = ['Staff Engineer at Brown', 'Engineer since 2015', 'Coached at Otter Swim'];
  expect(invented.filter((line) => ResumeClaims.claimProblem(line, summary) === null)).toEqual([]);
  // A summary line checked before the envelope keeps its basis; any other basis hides it.
  const line = {
    part: 'Summary',
    text: 'Platform engineer who keeps queues fast',
    factIds: [],
  } as const;
  expect(
    ResumeGrounding.groundedLine(
      { ...line, basis: ResumeGrounding.basisOf(['Platform engineer', 'I keep queues fast.']) },
      career,
    ),
  ).toBe(true);
  expect(
    ResumeGrounding.groundedLine({ ...line, basis: ResumeGrounding.basisOf(summary) }, career),
  ).toBe(true);
  expect(ResumeGrounding.groundedLine({ ...line, basis: 'other' }, career)).toBe(false);
});

test('swapping cited projects between employers invalidates the summary, and a no-role project gets no job headers', () => {
  const twoProjects = {
    ...baseBank,
    projects: [
      { ...baseBank.projects[0], id: 'p-pay', roleId: 'r-a', name: 'Payments' },
      { ...baseBank.projects[0], id: 'p-hire', roleId: 'r-b', name: 'Hiring' },
      { ...baseBank.projects[0], id: 'p-ind', roleId: '', name: 'Open CLI' },
    ] as const,
    facts: [
      { id: 'f-pay', projectId: 'p-pay', text: 'Built the payments service.', ...stamps },
      { id: 'f-hire', projectId: 'p-hire', text: 'Led hiring.', ...stamps },
      { id: 'f-ind', projectId: 'p-ind', text: 'Shipped an open CLI tool.', ...stamps },
    ],
  };
  const before = ResumeGrounding.groundingOf(twoProjects);
  const sourcesBefore = before.sourcesOf({ part: 'Summary', factIds: ['f-pay', 'f-hire'] }) ?? [];
  const summaryLine = {
    part: 'Summary' as const,
    text: 'Built the payments service at Alpha Co and led hiring at Brown Labs',
    factIds: ['f-pay', 'f-hire'],
    basis: ResumeGrounding.basisOf(sourcesBefore),
  };
  expect(ResumeGrounding.groundedLine(summaryLine, before)).toBe(true);

  const swapped = ResumeGrounding.groundingOf({
    ...twoProjects,
    projects: [
      { ...twoProjects.projects[0], roleId: 'r-b' },
      { ...twoProjects.projects[1], roleId: 'r-a' },
      twoProjects.projects[2],
    ],
  });
  const sourcesAfter = swapped.sourcesOf({ part: 'Summary', factIds: ['f-pay', 'f-hire'] }) ?? [];
  expect(ResumeGrounding.basisOf(sourcesAfter)).not.toBe(ResumeGrounding.basisOf(sourcesBefore));
  expect(ResumeGrounding.groundedLine(summaryLine, swapped)).toBe(false);

  // An independent project (no role) never receives employer job headers.
  const indSources = before.sourcesOf({ part: 'Summary', factIds: ['f-ind'] }) ?? [];
  expect(indSources.some((source) => source.startsWith('Job:'))).toBe(false);
  expect(ResumeClaims.claimProblem('Shipped an open CLI tool at Alpha Co', indSources)).toBe(
    '“Alpha” is not in the facts behind this line.',
  );

  // Swapping projects between two roles at the SAME employer (e.g. a promotion) also changes the basis.
  const promoted = {
    ...twoProjects,
    roles: [
      {
        ...roleA,
        id: 'r-eng',
        employer: 'Alpha Co',
        title: 'Engineer',
        start: '2019-01',
        end: '2021-12',
      },
      { ...roleA, id: 'r-dir', employer: 'Alpha Co', title: 'Director', start: '2022-01', end: '' },
    ],
    projects: [
      { ...twoProjects.projects[0], id: 'p-pay', roleId: 'r-eng', name: 'Payments' },
      { ...twoProjects.projects[1], id: 'p-hire', roleId: 'r-dir', name: 'Hiring' },
    ] as const,
  };
  const promoBefore = ResumeGrounding.groundingOf(promoted);
  const promoSources =
    promoBefore.sourcesOf({ part: 'Summary', factIds: ['f-pay', 'f-hire'] }) ?? [];
  const promoLine = {
    part: 'Summary' as const,
    text: 'Built the payments service as Engineer and led hiring as Director at Alpha Co',
    factIds: ['f-pay', 'f-hire'],
    basis: ResumeGrounding.basisOf(promoSources),
  };
  expect(ResumeGrounding.groundedLine(promoLine, promoBefore)).toBe(true);
  const promoSwapped = ResumeGrounding.groundingOf({
    ...promoted,
    projects: [
      { ...promoted.projects[0], roleId: 'r-dir' },
      { ...promoted.projects[1], roleId: 'r-eng' },
    ],
  });
  expect(ResumeGrounding.groundedLine(promoLine, promoSwapped)).toBe(false);
});
