import { afterBoot } from '@/lib/studio/after-boot';

/**
 * The studio: the owner's surface. Each place is a tab, and each tab other
 * than Home holds a stack. `StudioShell` has a web file and a native file.
 * The `+spa` folder renders it in the browser. Design:
 * docs/design/proposals/app-shell.md.
 */
const StudioShell = afterBoot(() => import('@/lib/studio/layout'), 'StudioShell');

export default function StudioLayout() {
  return <StudioShell />;
}
