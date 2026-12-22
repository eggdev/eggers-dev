import * as Bank from '@repo/bank/contract/bank';
import * as Presentation from '@repo/sync/contract/presentation';

/**
 * Presentation contract for knowledge bank projects: keeps spatial archetype,
 * decision-changing fields, direct edits, and deleted chrome co-located with
 * the wire contract without altering `contract.json`.
 */
export const projectPresentation = Presentation.presentation(Bank.projectRecord, {
  archetype: 'focus-surface',
  lead: ['name', 'result', 'private'],
  secondary: ['roleId', 'context', 'action', 'updatedAt'],
  directEdits: [
    {
      field: 'private',
      affordance: 'inline privacy toggle',
      command: 'bank/mark-private',
    },
    {
      field: 'name',
      affordance: 'inline editor beside the heading',
      command: 'bank/edit-project',
    },
  ],
  chromeDeleted: ['competing edit toolbars', 'duplicate summary cards', 'modal edit walls'],
  detailOpensAs: {
    web: 'bounded reading surface inside the studio shell',
    native: 'pushed detail screen',
  },
  specimen: 'sheet-dismissal',
  chromeBudget: {
    desktopMaxRatio: 0.16,
    mobileMaxRatio: 0.14,
  },
});
