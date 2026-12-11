import { fitProblems } from '@repo/jobs/contract/problems';
import { command } from '@repo/sync/contract/command';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { list, oneOf, optional, shape, text } from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

export const linkedinId = 'linkedin';

export const linkedinLimits = {
  headline: 220,
  about: 2600,
  entry: 2000,
  entries: 30,
  reason: 300,
  stoppedAfterMs: 5 * 60 * 1000,
} as const;

const linkedinEntryField = shape({
  roleId: 'string',
  text: text({ max: linkedinLimits.entry }),
  factIds: list('string'),
  refused: optional(
    shape({
      text: text({ max: linkedinLimits.entry }),
      reason: text({ max: linkedinLimits.reason }),
    }),
  ),
});

export const linkedinRecord = record('LinkedIn', {
  fields: {
    id: 'string',
    state: oneOf('writing', 'ready', 'failed'),
    problem: oneOf(...fitProblems),
    headline: text({ max: linkedinLimits.headline }),
    about: text({ max: linkedinLimits.about }),
    entries: list(linkedinEntryField),
    bankVersion: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});

type LinkedIn = RowOf<typeof linkedinRecord>;
export type LinkedInEntry = LinkedIn['entries'][number];
export type LinkedInCopy = Pick<LinkedIn, 'headline' | 'about' | 'entries'>;

export const writeLinkedIn = command('jobs/write-linkedin', {
  input: { at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

export const editLinkedIn = command('jobs/edit-linkedin', {
  input: {
    section: oneOf('headline', 'about', 'entry'),
    roleId: optional('string'),
    text: text({ max: linkedinLimits.about }),
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

export const writeLinkedInJob = job('jobs/write-linkedin', { payload: {} });
