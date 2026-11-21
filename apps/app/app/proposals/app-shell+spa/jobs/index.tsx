import { devOnly } from '@/lib/proposals/dev-only';

/** Jobs: the list, filtered by the stage in the address. Development builds only. */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/studio-shell/jobs') : null,
  'JobsScreen',
);
