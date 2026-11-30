import { fitProblems } from '@repo/jobs/contract/problems';
import { command } from '@repo/sync/contract/command';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { list, oneOf, shape, text } from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/** The four parts of a resume bullet, in the order the resume shows them. */
export const resumeParts = ['Context', 'Action', 'Result', 'Learning'] as const;
export type ResumePart = (typeof resumeParts)[number];

/** The longest resume line, and the most lines one resume holds. */
export const resumeLimits = { line: 1000, lines: 24 } as const;

/**
 * One resume line: its part, its text, and the IDs of the bank facts behind
 * it. The text is a contiguous passage of one cited fact; `groundedLine` in
 * `resume-grounding.ts` holds the rule, and the server and screen both run it.
 */
export const resumeLineField = shape({
  part: oneOf(...resumeParts),
  text: text({ max: resumeLimits.line }),
  factIds: list('string'),
});

/**
 * The resume of one job, with the ID of the job. Only the server writes it:
 * the outbox from the posting, the fit rating and the bank, and the edit
 * command from the owner's shortened passages. `bankVersion` is the bank the
 * resume read, so the studio can tell that the bank changed since. A new run
 * keeps the lines of the last one while it writes.
 */
export const resumeRecord = record('Resume', {
  fields: {
    id: 'string',
    state: oneOf('writing', 'ready', 'failed'),
    problem: oneOf(...fitProblems),
    lines: list(resumeLineField),
    bankVersion: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Resume = RowOf<typeof resumeRecord>;

/**
 * Asks the server to write the resume of a rated job, or to write it again.
 * The server marks it as writing and writes it after the commit. The model
 * call never runs inside the command.
 */
export const writeResume = command('jobs/write-resume', {
  input: { id: 'string', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
  tool: 'none',
});

/** Saves the owner's edit of a ready resume. The server refuses a line that is not a passage of a fact it cites. */
export const editResume = command('jobs/edit-resume', {
  input: { id: 'string', lines: list(resumeLineField), at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
  tool: 'none',
});

/** Writes the resume of one job with the model. */
export const writeResumeJob = job('jobs/write-resume', { payload: { jobId: 'string' } });
