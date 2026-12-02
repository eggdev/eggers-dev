import { afterBoot } from '@/lib/studio/after-boot';

/** The summary of the owner's applications, pushed from the Jobs list. */
const ApplicationsScreen = afterBoot(
  () => import('@features/studio/screens/job-applications-screen'),
  'ApplicationsScreen',
);

export default function ApplicationsRoute() {
  return <ApplicationsScreen />;
}
