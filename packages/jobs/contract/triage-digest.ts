import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Fields from '@repo/sync/contract/fields';
import * as Record from '@repo/sync/contract/record';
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

export const closestRejectedField = Fields.shape({
  postingKey: 'string',
  company: Fields.text({ max: triageDigestLimits.company }),
  title: Fields.text({ max: triageDigestLimits.title }),
  url: Fields.text({ max: triageDigestLimits.url }),
  score: 'integer',
  confidence: 'integer',
  screenedAt: 'string',
});

export const triageDigestRecord = Record.record('TriageDigest', {
  fields: {
    id: 'string',
    windowHours: 'integer',
    screenedCount: 'integer',
    keptCount: 'integer',
    rejectedCount: 'integer',
    spamCount: 'integer',
    closestRejected: Fields.list(closestRejectedField),
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});

export type TriageDigest = RowOf<typeof triageDigestRecord>;
export type ClosestRejected = TriageDigest['closestRejected'][number];
