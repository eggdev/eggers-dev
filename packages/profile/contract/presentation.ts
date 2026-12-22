import * as Profile from '@repo/profile/contract/profile';
import * as Presentation from '@repo/sync/contract/presentation';

/**
 * Presentation contract for the owner profile: one record drives both the
 * Studio editor and the server-rendered public page without a publish step.
 */
export const profilePresentation = Presentation.presentation(Profile.profileRecord, {
  archetype: 'focus-surface',
  lead: ['name', 'headline', 'pitch'],
  secondary: ['place', 'email', 'showInSearch', 'updatedAt'],
  directEdits: [
    {
      field: 'headline',
      affordance: 'inline text field saving directly to /',
      command: 'profile/edit',
    },
    {
      field: 'pitch',
      affordance: 'inline multi-line editor saving directly to /',
      command: 'profile/edit',
    },
  ],
  chromeDeleted: ['separate publish toolbar', 'duplicate preview modal', 'floating status banners'],
  detailOpensAs: {
    web: 'reading-width profile editor beside the studio rail',
    native: 'scrolled form screen',
  },
  specimen: 'sheet-dismissal',
  chromeBudget: {
    desktopMaxRatio: 0.16,
    mobileMaxRatio: 0.14,
  },
});
