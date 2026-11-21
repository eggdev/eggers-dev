import { devOnly } from '@/lib/proposals/dev-only';

/** Home: the conversation with the studio. Development builds only. */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/studio-shell/home') : null,
  'HomeScreen',
);
