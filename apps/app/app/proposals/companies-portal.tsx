import { Suspense, lazy } from 'react';

/**
 * The design proposal for the Companies portal,
 * docs/design/proposals/companies-portal.md. Development only: a production
 * build reads `import.meta.env.DEV` as false, drops the import, and leaves
 * an empty page.
 */
const Prototype = import.meta.env.DEV
  ? lazy(async () => {
      const { CompaniesPortalProposal } = await import('@/lib/proposals/companies-portal');
      return { default: CompaniesPortalProposal };
    })
  : null;

export default function CompaniesPortalProposalRoute() {
  if (!Prototype) {
    return null;
  }
  return (
    <Suspense fallback={null}>
      <Prototype />
    </Suspense>
  );
}
