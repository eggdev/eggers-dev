import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

/** One project, pushed from the bank. */
const ProjectScreen = afterBoot(
  () => import('@features/studio/screens/project-screen'),
  'ProjectScreen',
);

export default function ProjectRoute() {
  const { id } = useParams<{ id: string }>();
  return <ProjectScreen id={id ?? ''} />;
}
