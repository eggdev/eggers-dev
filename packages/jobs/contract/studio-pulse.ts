import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Record from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

export const studioPulseId = 'pulse';

export const studioPulseRecord = Record.record('StudioPulse', {
  groups: [EngineGroups.organizationGroup.ofScope],
  fields: {
    id: 'string',
    jobsRev: 'integer',
    companiesRev: 'integer',
    resumesRev: 'integer',
    boardsRev: 'integer',
    updatedAt: 'string',
  },
});

export type StudioPulse = RowOf<typeof studioPulseRecord>;
