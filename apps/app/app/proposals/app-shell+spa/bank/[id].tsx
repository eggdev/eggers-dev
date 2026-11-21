import { devOnly } from '@/lib/proposals/dev-only';

/** One project, pushed from the bank. Development builds only. */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/studio-shell/project') : null,
  'ProjectScreen',
);
