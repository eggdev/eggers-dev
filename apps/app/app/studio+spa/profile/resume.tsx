import { afterBoot } from '@/lib/studio/after-boot';

const GeneralResumeScreen = afterBoot(
  () => import('@features/studio/screens/general-resume-screen'),
  'GeneralResumeScreen',
);

export default function GeneralResumeRoute() {
  return <GeneralResumeScreen />;
}
