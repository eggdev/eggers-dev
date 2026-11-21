import { afterBoot } from '@/lib/studio/after-boot';

/** The form that adds a job by hand, pushed from the Jobs list or from Home. */
const JobAddScreen = afterBoot(
  () => import('@features/studio/screens/job-add-screen'),
  'JobAddScreen',
);

export default function JobAddRoute() {
  return <JobAddScreen />;
}
