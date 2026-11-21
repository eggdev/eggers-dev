import { devOnly } from '@/lib/proposals/dev-only';

/**
 * The studio shell direction of the app shell proposal,
 * docs/design/proposals/app-shell.md. Each place is a tab, and each tab
 * other than Home holds a stack. `StudioShellTabs` has a web file and a
 * native file. Development builds only.
 */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/studio-shell/layout') : null,
  'StudioShellTabs',
);
