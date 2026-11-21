import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

/** One job and its fit rating, pushed from the list. */
const JobScreen = afterBoot(() => import('@features/studio/screens/job-screen'), 'JobScreen');

export default function JobRoute() {
  const { id } = useParams<{ id: string }>();
  return <JobScreen id={id ?? ''} />;
}
