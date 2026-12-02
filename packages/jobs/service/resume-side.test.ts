import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import {
  basisOf,
  groundedLine,
  groundingOf,
  mixesSideAndJob,
  sideSource,
} from '@repo/jobs/contract/resume-grounding';
import {
  checkInstructions,
  judged,
  resumeInstructions,
  storedLines,
} from '@repo/jobs/service/resume';

const at = '2026-11-01T00:00:00.000Z';
const role = (id: string, employer: string, fields: Partial<Role> = {}): Role => ({
  id,
  employer,
  title: 'Engineer',
  start: '2021-03',
  end: '',
  private: false,
  createdAt: at,
  updatedAt: at,
  ...fields,
});
const project = (id: string, roleId: string, name: string): Project => ({
  id,
  roleId,
  name,
  context: '',
  action: '',
  result: '',
  learning: '',
  private: false,
  createdAt: at,
  updatedAt: at,
});
const fact = (id: string, projectId: string, text: string): Fact => ({
  id,
  projectId,
  text,
  private: false,
  createdAt: at,
  updatedAt: at,
});

const bankWith = (orbit: Role) => ({
  roles: [role('r-job', 'Quillfeather Systems'), orbit],
  projects: [
    project('p-job', 'r-job', 'Payments queue'),
    project('p-orbit', 'r-orbit', 'Scheduler'),
  ],
  facts: [
    fact('f-job', 'p-job', 'Cut the queue backlog by 40 percent.'),
    fact('f-orbit', 'p-orbit', 'Built a scheduler that runs 900 jobs a day.'),
  ],
  technologies: [],
  profile: { headline: '', pitch: '' },
});
const asJob = bankWith(role('r-orbit', 'Orbit'));
const asSide = bankWith(role('r-orbit', 'Orbit', { kind: 'side' }));

test('a side role adds a source that says it is no employer, and a job adds none', () => {
  const side = groundingOf(asSide).sourcesOf({ part: 'Action', factIds: ['f-orbit'] }) ?? [];
  expect(side).toContain(sideSource('Orbit'));
  const job = groundingOf(asJob).sourcesOf({ part: 'Action', factIds: ['f-orbit'] }) ?? [];
  expect(job.join(' ')).not.toContain('side project');
  expect(checkInstructions).toContain('side project of the person');
});

test('a reworded line about a role goes stale when the role turns into a side project, or back; a quote stays', () => {
  const reworded: ResumeLine = {
    part: 'Action',
    text: 'Built a scheduler as an Engineer at Orbit',
    factIds: ['f-orbit'],
    basis: basisOf(groundingOf(asJob).sourcesOf({ part: 'Action', factIds: ['f-orbit'] }) ?? []),
  };
  expect(groundedLine(reworded, groundingOf(asJob))).toBe(true);
  expect(groundedLine(reworded, groundingOf(asSide))).toBe(false);
  const sideLine: ResumeLine = {
    ...reworded,
    text: 'Built a scheduler for Orbit',
    basis: basisOf(groundingOf(asSide).sourcesOf({ part: 'Action', factIds: ['f-orbit'] }) ?? []),
  };
  expect(groundedLine(sideLine, groundingOf(asSide))).toBe(true);
  expect(groundedLine(sideLine, groundingOf(asJob))).toBe(false);
  const quote: ResumeLine = { part: 'Action', text: 'Built a scheduler', factIds: ['f-orbit'] };
  expect(groundedLine(quote, groundingOf(asJob))).toBe(true);
  expect(groundedLine(quote, groundingOf(asSide))).toBe(true);
});

test('a bullet that cites a job and a side project is refused, and its first fact takes its place', () => {
  const grounding = groundingOf(asSide);
  const draft = {
    part: 'Result' as const,
    text: 'Cut the queue backlog by 40 percent',
    factIds: ['f-job', 'f-orbit'],
  };
  const verdict = judged(draft, grounding);
  expect(verdict).toEqual({ draft, kind: 'refused', reason: mixesSideAndJob });
  const [stored] = storedLines([verdict], () => null, grounding, { headline: '', pitch: '' });
  expect(stored).toMatchObject({
    text: 'Cut the queue backlog by 40 percent.',
    factIds: ['f-job'],
    refused: { reason: mixesSideAndJob },
  });
  // The same two facts are fine while Orbit is a job, and a stored line that mixes them hides once it is not.
  expect(judged(draft, groundingOf(asJob)).kind).toBe('quote');
  expect(groundedLine(draft, grounding)).toBe(false);
  expect(resumeInstructions).toContain("Never cite a side project's facts and a role's facts");
});
