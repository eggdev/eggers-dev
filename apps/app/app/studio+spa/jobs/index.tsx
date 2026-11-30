import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

/** Jobs: the list, filtered by the stage in the address. */
const JobsScreen = afterBoot(() => import('@features/studio/screens/jobs-screen'), 'JobsScreen');

export default function JobsRoute() {
  const { stage } = useParams<{ stage?: string }>();
  return <JobsScreen stage={typeof stage === 'string' ? stage : undefined} />;
}
