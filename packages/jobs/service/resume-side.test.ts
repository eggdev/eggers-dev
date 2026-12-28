import { expect, test } from 'bun:test';

import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as Resume from '@repo/jobs/service/resume';
import * as ResumeSlots from '@repo/jobs/service/resume-slots';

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
  const side =
    ResumeGrounding.groundingOf(asSide).sourcesOf({ part: 'Action', factIds: ['f-orbit'] }) ?? [];
  expect(side).toContain(ResumeGrounding.sideSource('Orbit'));
  const job =
    ResumeGrounding.groundingOf(asJob).sourcesOf({ part: 'Action', factIds: ['f-orbit'] }) ?? [];
  expect(job.join(' ')).not.toContain('side project');
  expect(Resume.checkInstructions).toContain('side project of the person');
});

test('a reworded line about a role goes stale when the role turns into a side project, or back; a quote stays', () => {
  const reworded: ResumeLine = {
    part: 'Action',
    text: 'Built a scheduler as an Engineer at Orbit',
    factIds: ['f-orbit'],
    basis: ResumeGrounding.basisOf(
      ResumeGrounding.groundingOf(asJob).sourcesOf({ part: 'Action', factIds: ['f-orbit'] }) ?? [],
    ),
  };
  expect(ResumeGrounding.groundedLine(reworded, ResumeGrounding.groundingOf(asJob))).toBe(true);
  expect(ResumeGrounding.groundedLine(reworded, ResumeGrounding.groundingOf(asSide))).toBe(false);
  const sideLine: ResumeLine = {
    ...reworded,
    text: 'Built a scheduler for Orbit',
    basis: ResumeGrounding.basisOf(
      ResumeGrounding.groundingOf(asSide).sourcesOf({ part: 'Action', factIds: ['f-orbit'] }) ?? [],
    ),
  };
  expect(ResumeGrounding.groundedLine(sideLine, ResumeGrounding.groundingOf(asSide))).toBe(true);
  expect(ResumeGrounding.groundedLine(sideLine, ResumeGrounding.groundingOf(asJob))).toBe(false);
  const quote: ResumeLine = {
    part: 'Action',
    text: 'Built a scheduler that runs 900 jobs a day.',
    factIds: ['f-orbit'],
  };
  expect(ResumeGrounding.groundedLine(quote, ResumeGrounding.groundingOf(asJob))).toBe(true);
  expect(ResumeGrounding.groundedLine(quote, ResumeGrounding.groundingOf(asSide))).toBe(true);
});

test('a bullet that cites a job and a side project is refused, and its first fact takes its place', () => {
  const grounding = ResumeGrounding.groundingOf(asSide);
  const draft = {
    part: 'Result' as const,
    text: 'Cut the queue backlog by 40 percent',
    factIds: ['f-job', 'f-orbit'],
  };
  const verdict = Resume.judged(draft, grounding);
  expect(verdict).toEqual({ draft, kind: 'refused', reason: ResumeGrounding.mixesSideAndJob });
  const [stored] = Resume.storedLines([verdict], () => null, grounding, {
    headline: '',
    pitch: '',
  });
  expect(stored).toMatchObject({
    text: 'Cut the queue backlog by 40 percent.',
    factIds: ['f-job'],
    refused: { reason: ResumeGrounding.mixesSideAndJob },
  });
  // While Orbit is a job the two facts belong to two roles, which no bullet joins either, and a stored line that mixes them hides.
  expect(Resume.judged(draft, ResumeGrounding.groundingOf(asJob))).toEqual({
    draft,
    kind: 'refused',
    reason: ResumeGrounding.mixesParents,
  });
  expect(ResumeGrounding.groundedLine(draft, grounding)).toBe(false);
  expect(ResumeGrounding.groundedLine(draft, ResumeGrounding.groundingOf(asJob))).toBe(false);
  expect(Resume.resumeInstructions).toContain(
    'Never join facts of two roles, or of a role and a side project',
  );
});

/** Two jobs, two projects in the current one, and a project of no role. */
const twoRoles = {
  roles: [
    role('r-now', 'Quillfeather Systems', { start: '2022-01' }),
    role('r-old', 'Brindlewood Maps', { start: '2018-01', end: '2021-12' }),
  ],
  projects: [
    project('p-azure', 'r-now', 'Platform'),
    project('p-queue', 'r-now', 'Payments queue'),
    project('p-aws', 'r-old', 'Batch jobs'),
    project('p-talk', '', 'Conference talk'),
  ],
  facts: [
    fact('f-azure', 'p-azure', 'Ran production services on Azure with AKS and Functions.'),
    fact('f-queue', 'p-queue', 'Cut the queue backlog by 40 percent.'),
    fact('f-aws', 'p-aws', 'Deployed batch workloads on AWS.'),
    fact('f-talk', 'p-talk', 'Spoke about queues at a regional conference.'),
  ],
  technologies: [],
  profile: { headline: '', pitch: '' },
};

test('a bullet keeps to the facts of one role or one project of no role; a summary line may join roles', () => {
  const grounding = ResumeGrounding.groundingOf(twoRoles);
  // The older role's AWS work would read as work at the current employer, and the pooled sources would let "AWS" pass.
  const pooled = {
    part: 'Action' as const,
    text: 'Ran production services on AWS',
    factIds: ['f-azure', 'f-aws'],
  };
  expect(Resume.judged(pooled, grounding)).toEqual({
    draft: pooled,
    kind: 'refused',
    reason: ResumeGrounding.mixesParents,
  });
  const [fallback] = Resume.storedLines([Resume.judged(pooled, grounding)], () => null, grounding, {
    headline: '',
    pitch: '',
  });
  expect(fallback).toMatchObject({
    text: 'Ran production services on Azure with AKS and Functions.',
    factIds: ['f-azure'],
    refused: { reason: ResumeGrounding.mixesParents },
  });
  // A job's fact with a project of no role would put project work under Experience.
  const withTalk = {
    part: 'Result' as const,
    text: 'Cut the queue backlog by 40 percent.',
    factIds: ['f-queue', 'f-talk'],
  };
  expect(Resume.judged(withTalk, grounding)).toMatchObject({
    kind: 'refused',
    reason: ResumeGrounding.mixesParents,
  });
  expect(ResumeGrounding.groundedLine(withTalk, grounding)).toBe(false);
  // Two projects of one role may share a bullet.
  const oneRole = { ...withTalk, factIds: ['f-queue', 'f-azure'] };
  expect(Resume.judged(oneRole, grounding).kind).toBe('quote');
  expect(ResumeGrounding.groundedLine(oneRole, grounding)).toBe(true);
  // A summary line sits under no role, so it may join them.
  const summary = {
    part: 'Summary' as const,
    text: 'Cut the queue backlog by 40 percent.',
    factIds: ['f-queue', 'f-aws'],
  };
  expect(Resume.judged(summary, grounding).kind).toBe('quote');
});

test('writer and verifier instructions enforce two-lane framing and honest award/maturity rules', () => {
  expect(Resume.resumeInstructions).toContain('Staff/Principal IC targets');
  expect(Resume.resumeInstructions).toContain('Director/Head targets');
  expect(Resume.resumeInstructions).toContain('Preserve award nominations vs wins verbatim');
  expect(Resume.checkInstructions).toContain('awards, credits and maturity');
});

test('summary instructions apply Primacy-Recency without 3-adjective padding', () => {
  const targeted = ResumeSlots.summaryInstructionsOf(false);
  const general = ResumeSlots.summaryInstructionsOf(true);
  for (const text of [targeted, general]) {
    expect(text).toContain('Primacy-Recency');
    expect(text).toContain('concrete numbers, mechanisms, and verified technologies');
    expect(text).toContain('sharpest outcome or capability');
    expect(text).toContain('Never pad with 3-adjective lists');
  }
  expect(targeted).toContain('strongest verified role and domain proof for the target lane');
});
