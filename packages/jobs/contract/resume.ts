import { fitProblems } from '@repo/jobs/contract/problems';
import { command } from '@repo/sync/contract/command';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { list, oneOf, optional, shape, text } from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/** The one resume that describes the owner's public career, without a job. */
export const generalResumeId = 'general';

/**
 * The parts of a resume line. `Summary` is a line of the summary at the top,
 * from the profile's headline and pitch. The other four are the parts of a
 * project, and the experience bullets use Context, Action and Result. A
 * resume leaves Learning out: learning belongs in an interview, and outcomes
 * on the resume. A resume written before that may still hold a Learning
 * line, and the screen and the exports skip it.
 */
export const resumeParts = ['Summary', 'Context', 'Action', 'Result', 'Learning'] as const;
export type ResumePart = (typeof resumeParts)[number];

/** The parts that the writer may give an experience bullet. */
export const bulletParts = ['Context', 'Action', 'Result'] as const;

/** Why an immutable resume snapshot was saved. */
export const resumeSnapshotReasons = ['applied', 'rewrite', 'manual'] as const;
export type ResumeSnapshotReason = (typeof resumeSnapshotReasons)[number];

/**
 * The longest resume line, the most bullets and summary lines one resume
 * holds, and how long a run may stay `writing` before it counts as stopped
 * and may start again.
 */
export const resumeLimits = {
  line: 1000,
  lines: 24,
  summary: 3,
  reason: 300,
  basis: 16,
  snapshots: 8,
  stoppedAfterMs: 5 * 60 * 1000,
} as const;

/**
 * One resume line: its part, its text, and the IDs of the bank facts behind
 * it. A Summary line may name no fact: its sources are the profile's
 * headline and pitch. `resume-grounding.ts` holds the check.
 *
 * - `refused`: the line the studio or the owner wrote, and why the check
 *   refused it. The line then holds the fact as the owner wrote it.
 * - `checking`: the owner's reworded edit waits for the model's check. The
 *   exports leave it out until the check ends.
 * - `basis`: the hash of the sources that the check read, so the screen can
 *   tell that a source changed since.
 *
 * The three came with reworded lines, so a line from before them has none.
 */
export const resumeLineField = shape({
  part: oneOf(...resumeParts),
  text: text({ max: resumeLimits.line }),
  factIds: list('string'),
  refused: optional(
    shape({ text: text({ max: resumeLimits.line }), reason: text({ max: resumeLimits.reason }) }),
  ),
  checking: 'boolean?',
  basis: optional(text({ max: resumeLimits.basis })),
});

const resumeDocumentField = shape({
  name: 'string',
  contact: list('string'),
  contactItems: optional(
    list(
      shape({
        kind: oneOf('email', 'phone', 'place', 'link'),
        label: 'string',
        href: 'string?',
      }),
    ),
  ),
  summary: list(text({ max: resumeLimits.line })),
  experience: list(
    shape({
      title: 'string',
      employer: 'string?',
      location: 'string?',
      dates: 'string?',
      detail: 'string',
      bullets: list(text({ max: resumeLimits.line })),
    }),
  ),
  projects: list(
    shape({
      name: 'string',
      part: 'string?',
      url: 'string?',
      href: 'string?',
      dates: 'string?',
      detail: 'string',
      bullets: list(text({ max: resumeLimits.line })),
    }),
  ),
  education: list(
    shape({
      school: 'string',
      degree: 'string?',
      dates: 'string?',
      detail: 'string',
    }),
  ),
  certifications: list('string'),
  certificationItems: optional(
    list(
      shape({
        name: 'string',
        issuer: 'string',
        year: 'string',
      }),
    ),
  ),
  skills: list(shape({ label: 'string', names: list('string') })),
});

export const resumeSnapshotField = shape({
  version: 'integer',
  reason: oneOf(...resumeSnapshotReasons),
  savedAt: 'string',
  bankVersion: 'string',
  lines: list(resumeLineField),
  document: optional(resumeDocumentField),
});

/**
 * A resume, with the job ID or the reserved general resume ID. Only the server writes it:
 * the outbox from the posting, the fit rating, the profile and the bank, and
 * the edit command from the owner's lines. `bankVersion` is the bank the
 * resume read, so the studio can tell that the bank changed since. A new run
 * keeps the lines of the last one while it writes, and a failed run keeps
 * them too.
 */
export const resumeRecord = record('Resume', {
  fields: {
    id: 'string',
    state: oneOf('writing', 'ready', 'failed'),
    problem: oneOf(...fitProblems),
    lines: list(resumeLineField),
    bankVersion: 'string',
    snapshots: optional(list(resumeSnapshotField)),
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Resume = RowOf<typeof resumeRecord>;
export type ResumeSnapshot = NonNullable<Resume['snapshots']>[number];

/** One line as the server stores it. */
export type ResumeLine = {
  readonly part: ResumePart;
  readonly text: string;
  readonly factIds: ReadonlyArray<string>;
  readonly refused?: { readonly text: string; readonly reason: string } | null;
  readonly checking?: boolean | null;
  readonly basis?: string | null;
};

/**
 * Asks the server to write the resume of a rated job, or to write it again.
 * The server marks it as writing and writes it after the commit. The model
 * call never runs inside the command.
 */
export const writeResume = command('jobs/write-resume', {
  input: { id: 'string', allowFlagged: 'boolean?', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Saves the owner's line by its index in `lines`; the index just past the
 * last line adds a line, which names its facts in `factIds`. The server
 * refuses a line that states a number, a name or a date its sources do not
 * hold. A line that quotes the start of a sentence of a cited fact is saved
 * at once. A reworded line is saved as `checking`, and the model's check
 * after the commit keeps it or refuses it. The other lines stay as they are,
 * hidden ones too.
 */
export const editResume = command('jobs/edit-resume', {
  input: {
    id: 'string',
    index: 'integer',
    text: text({ max: resumeLimits.line }),
    factIds: optional(list('string')),
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Saves an immutable snapshot of the job's current resume lines immediately. */
export const saveResumeSnapshot = command('jobs/save-resume-snapshot', {
  input: { id: 'string', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Writes the resume of one job with the model, when the resume is
 * `writing`. Otherwise it checks the owner's reworded lines that wait as
 * `checking`.
 */
export const writeResumeJob = job('jobs/write-resume', {
  payload: { jobId: 'string', allowFlagged: 'boolean?' },
});
