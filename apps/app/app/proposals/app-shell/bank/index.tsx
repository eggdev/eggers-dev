import { devOnly } from '@/lib/proposals/dev-only';

/** The knowledge bank: roles, then projects. Development builds only. */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/studio-shell/bank') : null,
  'BankScreen',
);
