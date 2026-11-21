import { setResponseHeaders } from 'one';

import { devOnly } from '@/lib/proposals/dev-only';

/**
 * The public page of the app shell proposal, docs/design/proposals/app-shell.md.
 * It stands alone, outside the studio shell. The `+ssr` suffix renders it on
 * the server for each request, so a profile edit shows on the next load. The
 * root layout lists it as a public route, so it renders with no boot gate and
 * no sync. Adoption moves this file to its address. Development builds only:
 * a production loader returns nothing, and the route renders nothing.
 */
export async function loader() {
  // No shared cache holds the page, so the next request reads the profile again.
  await setResponseHeaders((headers) => {
    headers.set('Cache-Control', 'private, no-cache');
  });
  if (!import.meta.env.DEV) {
    return null;
  }
  const { loadPublicPage } = await import('@/lib/proposals/public-page/public-profile');
  return loadPublicPage();
}

const Page = devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/public-page/public-page') : null,
  'PublicPage',
);

/**
 * The page reads the loader with `useLoader`. That call sits in the proposal
 * code, so a production build drops it, and the first screen of each other
 * page stays the same.
 */
export default function PublicPageRoute() {
  return <Page loader={loader} />;
}
