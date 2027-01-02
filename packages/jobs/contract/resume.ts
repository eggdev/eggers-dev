import * as Problems from '@repo/jobs/contract/problems';
import { jobsServerGroup } from '@repo/jobs/contract/server-group';
import * as Command from '@repo/sync/contract/command';
import * as Fields from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import * as Record from '@repo/sync/contract/record';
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
 * and may start again. A resume holds at most one Summary line (which may
 * contain multiple sentences, with no line breaks).
 */
export const resumeLimits = {
  line: 1000,
  lines: 24,
  summary: 1,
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
export const resumeLineField = Fields.shape({
  part: Fields.oneOf(...resumeParts),
  text: Fields.text({ max: resumeLimits.line }),
  factIds: Fields.list('string'),
  refused: Fields.optional(
    Fields.shape({
      text: Fields.text({ max: resumeLimits.line }),
      reason: Fields.text({ max: resumeLimits.reason }),
    }),
  ),
  checking: 'boolean?',
  basis: Fields.optional(Fields.text({ max: resumeLimits.basis })),
});

const resumeDocumentField = Fields.shape({
  name: 'string',
  contact: Fields.list('string'),
  contactItems: Fields.optional(
    Fields.list(
      Fields.shape({
        kind: Fields.oneOf('email', 'phone', 'place', 'link'),
        label: 'string',
        href: 'string?',
      }),
    ),
  ),
  summary: Fields.list(Fields.text({ max: resumeLimits.line })),
  experience: Fields.list(
    Fields.shape({
      title: 'string',
      employer: 'string?',
      location: 'string?',
      dates: 'string?',
      detail: 'string',
      bullets: Fields.list(Fields.text({ max: resumeLimits.line })),
    }),
  ),
  projects: Fields.list(
    Fields.shape({
      name: 'string',
      part: 'string?',
      url: 'string?',
      href: 'string?',
      dates: 'string?',
      detail: 'string',
      bullets: Fields.list(Fields.text({ max: resumeLimits.line })),
    }),
  ),
  education: Fields.list(
    Fields.shape({
      school: 'string',
      degree: 'string?',
      dates: 'string?',
      detail: 'string',
    }),
  ),
  certifications: Fields.list('string'),
  certificationItems: Fields.optional(
    Fields.list(
      Fields.shape({
        name: 'string',
        issuer: 'string',
        year: 'string',
      }),
    ),
  ),
  skills: Fields.list(Fields.shape({ label: 'string', names: Fields.list('string') })),
});

export const resumeSnapshotField = Fields.shape({
  version: 'integer',
  reason: Fields.oneOf(...resumeSnapshotReasons),
  savedAt: 'string',
  bankVersion: 'string',
  lines: Fields.list(resumeLineField),
  document: Fields.optional(resumeDocumentField),
});

const resumeLineEditField = Fields.shape({
  index: 'integer',
  text: Fields.text({ max: resumeLimits.line }),
  factIds: Fields.list('string'),
  reason: Fields.optional(Fields.text({ max: resumeLimits.reason })),
});

/**
 * A resume, with the job ID or the reserved general resume ID. Only the server writes it:
 * the outbox from the posting, the fit rating, the profile and the bank, and
 * the edit command from the owner's lines. `bankVersion` is the bank the
 * resume read, so the studio can tell that the bank changed since. A new run
 * keeps the lines of the last one while it writes, and a failed run keeps
 * them too.
 */
export const resumeRecord = Record.record('Resume', {
  fields: {
    id: 'string',
    state: Fields.oneOf('writing', 'ready', 'failed'),
    problem: Fields.oneOf(...Problems.fitProblems),
    lines: Fields.list(resumeLineField),
    // The requested edit is pending until it is cleared on success or gets a refusal reason.
    lineEdit: Fields.optional(resumeLineEditField),
    bankVersion: 'string',
    snapshots: Fields.optional(Fields.list(resumeSnapshotField)),
    updatedAt: 'string',
  },
  groups: [jobsServerGroup.ofScope],
});
export type Resume = RowOf<typeof resumeRecord>;
export function canAddBullet(lines: ReadonlyArray<{ readonly part: ResumePart }>): boolean {
  return (
    lines.filter((line) => line.part !== 'Summary' && line.part !== 'Learning').length <
    resumeLimits.lines
  );
}

export type ResumeSnapshot = NonNullable<Resume['snapshots']>[number];
export type ResumeLineEdit = NonNullable<Resume['lineEdit']>;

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
export const writeResume = Command.command('jobs/write-resume', {
  input: { id: 'string', allowFlagged: 'boolean?', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Edits a visible line by its index in `lines`, or adds a bullet at its
 * length using `factIds`. Text changes wait in `lineEdit` for grounding
 * and the full resume's Pangram check. A structural action names the
 * visible line's original text and may name the adjacent visible sibling.
 * `expectedUpdatedAt` echoes the resume's `updatedAt` when the edit began.
 */
export const editResume = Command.command('jobs/edit-resume', {
  input: {
    id: 'string',
    index: 'integer',
    text: Fields.text({ max: resumeLimits.line }),
    factIds: Fields.optional(Fields.list('string')),
    action: Fields.optional(Fields.oneOf('up', 'down', 'remove')),
    expectedUpdatedAt: 'string?',
    targetIndex: 'integer?',
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Saves an immutable snapshot of the job's current resume lines immediately. */
export const saveResumeSnapshot = Command.command('jobs/save-resume-snapshot', {
  input: { id: 'string', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Writes the resume of one job with the model, when the resume is
 * `writing`, or checks the owner's queued inline edit. Old jobs also check
 * lines that wait as `checking`.
 */
export const writeResumeJob = job('jobs/write-resume', {
  payload: { jobId: 'string', allowFlagged: 'boolean?', editVersion: 'string?' },
});
