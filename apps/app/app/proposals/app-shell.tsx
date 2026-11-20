import { Suspense, lazy } from 'react';

/**
 * The design proposal for the app shell, docs/design/proposals/app-shell.md.
 * It is for development only. A production build reads `import.meta.env.DEV`
 * as false, drops the import, and leaves an empty page.
 */
const Prototype = import.meta.env.DEV
  ? lazy(async () => {
      const { AppShellProposal } = await import('@/lib/proposals/app-shell');
      return { default: AppShellProposal };
    })
  : null;

export default function AppShellProposalRoute() {
  if (!Prototype) {
    return null;
  }
  return (
    <Suspense fallback={null}>
      <Prototype />
    </Suspense>
  );
}
