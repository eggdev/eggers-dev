import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

/** Jobs: the list, filtered by the stage and ordered by the order in the address. */
const JobsScreen = afterBoot(() => import('@features/studio/screens/jobs-screen'), 'JobsScreen');

export default function JobsRoute() {
  const { stage, order } = useParams<{ stage?: string; order?: string }>();
  return (
    <JobsScreen
      stage={typeof stage === 'string' ? stage : undefined}
      order={typeof order === 'string' ? order : undefined}
    />
  );
}
