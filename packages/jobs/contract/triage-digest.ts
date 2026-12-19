import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { list, shape, text } from '@repo/sync/contract/fields';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/**
 * Rolling 24-hour rapid-triage digest synced to the studio so the owner can
 * calibrate what automated scraping kept vs filtered out and promote any
 * near-miss posting with one click.
 */

export const triageDigestId = 'digest';

export const triageDigestLimits = {
  windowHours: 24,
  closest: 10,
  company: 120,
  title: 200,
  url: 500,
} as const;

export const closestRejectedField = shape({
  postingKey: 'string',
  company: text({ max: triageDigestLimits.company }),
  title: text({ max: triageDigestLimits.title }),
  url: text({ max: triageDigestLimits.url }),
  score: 'integer',
  confidence: 'integer',
  screenedAt: 'string',
});

export const triageDigestRecord = record('TriageDigest', {
  fields: {
    id: 'string',
    windowHours: 'integer',
    screenedCount: 'integer',
    keptCount: 'integer',
    rejectedCount: 'integer',
    spamCount: 'integer',
    closestRejected: list(closestRejectedField),
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});

export type TriageDigest = RowOf<typeof triageDigestRecord>;
export type ClosestRejected = TriageDigest['closestRejected'][number];
