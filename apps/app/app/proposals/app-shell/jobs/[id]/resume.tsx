import { devOnly } from '@/lib/proposals/dev-only';

/** The resume for one job, pushed from the job. Development builds only. */
export default devOnly(
  import.meta.env.DEV ? () => import('@/lib/proposals/studio-shell/resume') : null,
  'ResumeScreen',
);
