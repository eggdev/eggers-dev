import { devOnly } from '@/lib/proposals/dev-only';

/** A preview of the public page, pushed from the profile. Development builds only. */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/studio-shell/public-page') : null,
  'PublicPageScreen',
);
