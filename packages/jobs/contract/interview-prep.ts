import * as Problems from '@repo/jobs/contract/problems';
import { jobsServerGroup } from '@repo/jobs/contract/server-group';
import * as Command from '@repo/sync/contract/command';
import * as Fields from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import * as Record from '@repo/sync/contract/record';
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
  questionsToAsk: 4,
  note: 1200,
  gap: 240,
  stoppedAfterMs: 5 * 60 * 1000,
} as const;

export const interviewPrepProblemField = Fields.shape({
  problem: Fields.text({ max: interviewPrepLimits.problem }),
  evidence: Fields.text({ max: interviewPrepLimits.evidence }),
});

export const interviewPrepQuestionField = Fields.shape({
  question: Fields.text({ max: interviewPrepLimits.question }),
  answer: Fields.text({ max: interviewPrepLimits.answer }),
  factIds: Fields.list('string'),
  gap: Fields.optional(Fields.text({ max: interviewPrepLimits.gap })),
  basis: Fields.optional(Fields.text({ max: 16 })),
});

export const interviewPrepQuestionToAskField = Fields.shape({
  question: Fields.text({ max: interviewPrepLimits.question }),
  why: Fields.text({ max: interviewPrepLimits.gap }),
});

export const interviewPrepRecord = Record.record('InterviewPrep', {
  fields: {
    id: 'string',
    state: Fields.oneOf('writing', 'ready', 'failed'),
    problem: Fields.oneOf(...Problems.fitProblems),
    roleProblems: Fields.list(interviewPrepProblemField),
    questions: Fields.list(interviewPrepQuestionField),
    questionsToAsk: Fields.optional(Fields.list(interviewPrepQuestionToAskField)),
    hiringManagerNote: Fields.text({ max: interviewPrepLimits.note }),
    hiringManagerFactIds: Fields.list('string'),
    bankVersion: 'string',
    updatedAt: 'string',
  },
  groups: [jobsServerGroup.ofScope],
});

export type InterviewPrep = RowOf<typeof interviewPrepRecord>;
export type InterviewPrepProblem = InterviewPrep['roleProblems'][number];
export type InterviewPrepQuestion = InterviewPrep['questions'][number];
export type InterviewPrepQuestionToAsk = NonNullable<InterviewPrep['questionsToAsk']>[number];

/** Asks the server to generate grounded interview prep for one job. */
export const writeInterviewPrep = Command.command('jobs/write-interview-prep', {
  input: { id: 'string', allowFlagged: 'boolean?', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

export const writeInterviewPrepJob = job('jobs/write-interview-prep', {
  payload: { jobId: 'string', allowFlagged: 'boolean?' },
});
