import * as Contract from '@repo/references/contract/references';
import * as Presentation from '@repo/sync/contract/presentation';

/** Presentation contract for reference records. */
export const referencePresentation = Presentation.presentation(Contract.referenceRecord, {
  archetype: 'triage-stream',
  lead: ['name', 'title', 'employer'],
  secondary: ['updatedAt'],
  directEdits: [],
  chromeDeleted: ['row card borders', 'inline delete buttons'],
  detailOpensAs: {
    web: 'side detail pane',
    native: 'detent form sheet',
  },
  specimen: 'sheet-dismissal',
  chromeBudget: {
    desktopMaxRatio: 0.25,
    mobileMaxRatio: 0.2,
  },
});
