import { fitProblems } from '@repo/jobs/contract/problems';
import { command } from '@repo/sync/contract/command';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { list, oneOf, optional, shape, text } from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/**
 * Private grounded interview prep per job: three concrete problems the role
 * solves, up to six likely interview questions answered strictly from cited
 * bank facts (including Learning facts) or marked as a bank gap, and a short
 * draft note to the hiring manager.
 */

export const interviewPrepLimits = {
  problem: 260,
  evidence: 320,
  problems: 3,
  question: 240,
  answer: 700,
  questions: 6,
  note: 1200,
  gap: 240,
  stoppedAfterMs: 5 * 60 * 1000,
} as const;

export const interviewPrepProblemField = shape({
  problem: text({ max: interviewPrepLimits.problem }),
  evidence: text({ max: interviewPrepLimits.evidence }),
});

export const interviewPrepQuestionField = shape({
  question: text({ max: interviewPrepLimits.question }),
  answer: text({ max: interviewPrepLimits.answer }),
  factIds: list('string'),
  gap: optional(text({ max: interviewPrepLimits.gap })),
  basis: optional(text({ max: 16 })),
});

export const interviewPrepRecord = record('InterviewPrep', {
  fields: {
    id: 'string',
    state: oneOf('writing', 'ready', 'failed'),
    problem: oneOf(...fitProblems),
    roleProblems: list(interviewPrepProblemField),
    questions: list(interviewPrepQuestionField),
    hiringManagerNote: text({ max: interviewPrepLimits.note }),
    hiringManagerFactIds: list('string'),
    bankVersion: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});

export type InterviewPrep = RowOf<typeof interviewPrepRecord>;
export type InterviewPrepProblem = InterviewPrep['roleProblems'][number];
export type InterviewPrepQuestion = InterviewPrep['questions'][number];

/** Asks the server to generate grounded interview prep for one job. */
export const writeInterviewPrep = command('jobs/write-interview-prep', {
  input: { id: 'string', allowFlagged: 'boolean?', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

export const writeInterviewPrepJob = job('jobs/write-interview-prep', {
  payload: { jobId: 'string', allowFlagged: 'boolean?' },
});
