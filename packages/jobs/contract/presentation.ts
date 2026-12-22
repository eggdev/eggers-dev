import * as Jobs from '@repo/jobs/contract/jobs';
import * as Presentation from '@repo/sync/contract/presentation';

/**
 * Presentation contract for jobs: keeps spatial archetype, decision-changing
 * fields, direct edits, and deleted chrome co-located with the wire contract
 * without altering `contract.json`.
 */
export const jobPresentation = Presentation.presentation(Jobs.jobRecord, {
  archetype: 'triage-stream',
  lead: ['title', 'company', 'stage'],
  secondary: ['place', 'foundAt', 'listed'],
  directEdits: [
    {
      field: 'stage',
      affordance: 'inline stage picker',
      command: 'jobs/set-stage',
    },
    {
      field: 'title',
      affordance: 'inline detail editor',
      command: 'jobs/edit',
    },
  ],
  chromeDeleted: ['row card borders', 'inline 20 KB posting previews', 'persistent delete buttons'],
  detailOpensAs: {
    web: 'dedicated job detail route beside the studio rail',
    native: 'full-screen detail route',
  },
  specimen: 'inline-property-picker',
  chromeBudget: {
    desktopMaxRatio: 0.22,
    mobileMaxRatio: 0.18,
  },
});
