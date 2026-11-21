import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

/** The resume for one job, pushed from the job. */
const ResumeScreen = afterBoot(
  () => import('@features/studio/screens/resume-screen'),
  'ResumeScreen',
);

export default function ResumeRoute() {
  const { id } = useParams<{ id: string }>();
  return <ResumeScreen id={id ?? ''} />;
}
