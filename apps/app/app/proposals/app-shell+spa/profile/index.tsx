import { devOnly } from '@/lib/proposals/dev-only';

/** The profile, which is always public. Development builds only. */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/studio-shell/profile') : null,
  'ProfileScreen',
);
