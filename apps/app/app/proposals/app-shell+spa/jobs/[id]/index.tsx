import { devOnly } from '@/lib/proposals/dev-only';

/** One job and its fit rating, pushed from the list. Development builds only. */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/studio-shell/job') : null,
  'JobScreen',
);
