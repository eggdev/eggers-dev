import * as Problems from '@repo/jobs/contract/problems';
import * as Command from '@repo/sync/contract/command';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Fields from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import * as Record from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

export const linkedinId = 'linkedin';

export const linkedinLimits = {
  headline: 220,
  about: 2600,
  entry: 2000,
  entries: 30,
  stoppedAfterMs: 5 * 60 * 1000,
} as const;

const linkedinEntryField = Fields.shape({
  roleId: 'string',
  text: Fields.text({ max: linkedinLimits.entry }),
  factIds: Fields.list('string'),
});

export const linkedinRecord = Record.record('LinkedIn', {
  fields: {
    id: 'string',
    state: Fields.oneOf('writing', 'ready', 'failed'),
    problem: Fields.oneOf(...Problems.fitProblems),
    headline: Fields.text({ max: linkedinLimits.headline }),
    about: Fields.text({ max: linkedinLimits.about }),
    entries: Fields.list(linkedinEntryField),
    bankVersion: 'string',
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});

export type LinkedIn = RowOf<typeof linkedinRecord>;
export type LinkedInEntry = LinkedIn['entries'][number];
export type LinkedInCopy = Pick<LinkedIn, 'headline' | 'about' | 'entries'>;

export const writeLinkedIn = Command.command('jobs/write-linkedin', {
  input: { at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

export const editLinkedIn = Command.command('jobs/edit-linkedin', {
  input: {
    section: Fields.oneOf('headline', 'about', 'entry'),
    roleId: Fields.optional('string'),
    text: Fields.text({ max: linkedinLimits.about }),
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

export const writeLinkedInJob = job('jobs/write-linkedin', { payload: {} });
