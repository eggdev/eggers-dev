import { devOnly } from '@/lib/proposals/dev-only';

/**
 * The public page of the app shell proposal, docs/design/proposals/app-shell.md.
 * It stands alone, outside the studio shell. The `+ssg` suffix renders it at
 * build time, and in development the server renders it on each request. The
 * root layout lists it as a public route, so it renders with no boot gate and
 * no sync. Adoption moves this file to its address. Development builds only.
 */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/public-page/public-page') : null,
  'PublicPage',
);
