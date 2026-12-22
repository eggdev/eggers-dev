import { jobsServerGroup } from '@repo/jobs/contract/server-group';
import * as Command from '@repo/sync/contract/command';
import * as Fields from '@repo/sync/contract/fields';
import * as RecordModule from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/**
 * What happens to a job after the owner finds it: its stages over time, how
 * the owner applied, the follow-up, the notes and the people at the company.
 * Every record here is private to the owner, as each record of jobs is.
 * `contract/jobs.ts` adds these fields to the Job record and lists the
 * contact record and the commands in the jobs contract.
 */

/** The stages of a job, in the order the owner moves a job through them. */
export const stages = ['Found', 'Saved', 'Applied', 'Interviewing', 'Offer', 'Closed'] as const;
export type Stage = (typeof stages)[number];

/** How the owner applied for a job. '' is not set yet. */
export const howApplied = ['cold', 'referral', 'recruiter', 'other'] as const;
export type HowApplied = (typeof howApplied)[number];

/** The words of each way to apply, as the screens show them. */
export const howAppliedLabels: globalThis.Record<HowApplied | '', string> = {
  '': 'Not set',
  cold: 'Cold application',
  referral: 'Referral',
  recruiter: 'Recruiter outreach',
  other: 'Other',
};

/** The kinds of a contact at a company. */
export const contactKinds = ['recruiter', 'hiring-manager', 'referral', 'other'] as const;
export type ContactKind = (typeof contactKinds)[number];

export const contactKindLabels: globalThis.Record<ContactKind, string> = {
  recruiter: 'Recruiter',
  'hiring-manager': 'Hiring manager',
  referral: 'Referral',
  other: 'Other',
};

/** The workplace of a posting, as its board says it. '' is a board that does not say. */
export const workplaces = ['Remote', 'Hybrid', 'On-site'] as const;
export type Workplace = (typeof workplaces)[number];

/** The longest value of each text of an application. */
export const applicationLimits = {
  notes: 10_000,
  name: 120,
  email: 200,
  link: 500,
  contactNotes: 2000,
  employment: 60,
  department: 120,
  pay: 200,
  /** An ISO time, as the commands take it. */
  time: 40,
} as const;

/** How many days after applying the follow-up falls, unless the owner moves it. */
export const followUpDays = 7;

const day = 24 * 60 * 60 * 1000;

/**
 * The details of a posting that its board gives, on the Job record:
 * `postedAt` is the board's own time of the posting and `closesAt` the last
 * day to apply, each '' for a typed job and a board that gives none. They came after the first release, so a client
 * reads a missing one as empty.
 */
export const postingFields = {
  postedAt: 'string?',
  closesAt: 'string?',
  workplace: Fields.optional(Fields.oneOf('', ...workplaces)),
  employment: Fields.optional(Fields.text({ max: applicationLimits.employment })),
  department: Fields.optional(Fields.text({ max: applicationLimits.department })),
  pay: Fields.optional(Fields.text({ max: applicationLimits.pay })),
} as const;

/**
 * The application fields of the Job record. `history` holds each stage the
 * owner set, with its time. `appliedAt` is set the first time the job
 * reaches Applied or Interviewing, and `followUpAt` then falls 7 days later;
 * '' is none. A client reads a missing one as empty.
 */
export const applicationFields = {
  history: Fields.optional(
    Fields.list(Fields.shape({ stage: Fields.oneOf(...stages), at: 'string' })),
  ),
  appliedAt: 'string?',
  appliedVia: Fields.optional(Fields.oneOf('', ...howApplied)),
  followUpAt: 'string?',
  notes: Fields.optional(Fields.text({ max: applicationLimits.notes })),
} as const;

/** The part of a job that a stage change reads and writes. */
type Staged = {
  readonly stage: Stage;
  readonly history?: ReadonlyArray<{ readonly stage: Stage; readonly at: string }> | null;
  readonly appliedAt?: string | null;
  readonly followUpAt?: string | null;
};

/** Whether a stage counts as having applied. Closed does not say whether the owner applied. */
const hasApplied = (stage: Stage) =>
  stage === 'Applied' || stage === 'Interviewing' || stage === 'Offer';

/** The follow-up date of an application made at `appliedAt`, a week later unless `days` says. */
export function followUpOf(appliedAt: string, days: number = followUpDays): string {
  return new Date(new Date(appliedAt).getTime() + days * day).toISOString();
}

/** The most days ahead a follow-up may fall. */
export const followUpMostDays = 365;

/**
 * A job moved to `stage` at `at`. The stage joins the history. The first
 * move to Applied or Interviewing sets `appliedAt`, and a move to Applied
 * then sets the follow-up a week later. A job at its stage already does not
 * change. The local change and the server both run it, so they agree.
 */
export function withStage<J extends Staged>(job: J, stage: Stage, at: string): J {
  if (job.stage === stage) {
    return job;
  }
  const applying = hasApplied(stage) && !job.appliedAt;
  return {
    ...job,
    stage,
    history: [...(job.history ?? []), { stage, at }],
    appliedAt: applying ? at : (job.appliedAt ?? ''),
    followUpAt: applying && stage === 'Applied' ? followUpOf(at) : (job.followUpAt ?? ''),
  };
}

/** Whether a stored time is an ISO time, or '' for none. */
export function isTimeOrEmpty(value: string): boolean {
  return value === '' || (/^\d{4}-\d{2}-\d{2}T/u.test(value) && !Number.isNaN(Date.parse(value)));
}

/**
 * A person at a company about one job: a recruiter, the hiring manager, a
 * referral or someone else, how to reach them, notes, and when the owner
 * last wrote to them ('' for never). Deleting the job deletes its contacts.
 */
export const contactRecord = RecordModule.record('JobContact', {
  fields: {
    id: 'string',
    jobId: 'string',
    name: Fields.text({ max: applicationLimits.name }),
    kind: Fields.oneOf(...contactKinds),
    email: Fields.text({ max: applicationLimits.email }),
    profileUrl: Fields.text({ max: applicationLimits.link }),
    notes: Fields.text({ max: applicationLimits.contactNotes }),
    lastContactedAt: 'string',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [jobsServerGroup.ofScope],
});
export type Contact = RowOf<typeof contactRecord>;

const time = Fields.text({ max: applicationLimits.time });

/**
 * Changes the application of a job: how the owner applied, when, the
 * follow-up date and the notes. A field left out keeps its value; a time of
 * '' clears it, so marking a follow-up done sends `followUpAt: ''`.
 * `followUpInDays` sets the follow-up that many days after the command's
 * own time instead, as "Follow up in a week" does.
 */
export const editApplication = Command.command('jobs/edit-application', {
  input: {
    id: 'string',
    appliedVia: Fields.optional(Fields.oneOf('', ...howApplied)),
    appliedAt: Fields.optional(time),
    followUpAt: Fields.optional(time),
    followUpInDays: 'integer?',
    notes: Fields.optional(Fields.text({ max: applicationLimits.notes })),
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Adds a contact to a job. The server refuses one with no name, and an email or link that is not one. */
export const addContact = Command.command('jobs/add-contact', {
  input: {
    id: 'new-id',
    jobId: 'string',
    name: Fields.text({ max: applicationLimits.name }),
    kind: Fields.oneOf(...contactKinds),
    email: Fields.text({ max: applicationLimits.email }),
    profileUrl: Fields.text({ max: applicationLimits.link }),
    notes: Fields.text({ max: applicationLimits.contactNotes }),
    lastContactedAt: time,
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Changes the fields of a contact that the input names. `contactedNow` sets
 * the last contact to the command's own time, as "Contacted today" does.
 */
export const editContact = Command.command('jobs/edit-contact', {
  input: {
    id: 'string',
    name: Fields.optional(Fields.text({ max: applicationLimits.name })),
    kind: Fields.optional(Fields.oneOf(...contactKinds)),
    email: Fields.optional(Fields.text({ max: applicationLimits.email })),
    profileUrl: Fields.optional(Fields.text({ max: applicationLimits.link })),
    notes: Fields.optional(Fields.text({ max: applicationLimits.contactNotes })),
    lastContactedAt: Fields.optional(time),
    contactedNow: 'boolean?',
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Deletes a contact. */
export const removeContact = Command.command('jobs/remove-contact', {
  input: { id: 'string' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

/** Why an email cannot be kept, or undefined. An empty one is fine. */
export function emailProblem(email: string): string | undefined {
  const value = email.trim();
  return value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value)
    ? undefined
    : 'Type an email such as name@company.com.';
}

/** Why a profile link cannot be kept, or undefined. An empty one is fine. */
export function profileProblem(link: string): string | undefined {
  const value = link.trim();
  return value === '' || /^https?:\/\/[^\s/]+\.[^\s]+$/iu.test(value)
    ? undefined
    : 'Paste the whole link, starting with https://.';
}

/** Why a contact cannot be kept, as a sentence, or undefined. The form and the server both ask. */
export function contactProblem(fields: {
  readonly name: string;
  readonly email: string;
  readonly profileUrl: string;
}): string | undefined {
  if (fields.name.trim() === '') {
    return 'Type the name of the contact.';
  }
  return emailProblem(fields.email) ?? profileProblem(fields.profileUrl);
}
