import { afterBoot } from '@/lib/studio/after-boot';

const LinkedInScreen = afterBoot(
  () => import('@features/studio/screens/linkedin-screen'),
  'LinkedInScreen',
);

export default function LinkedInRoute() {
  return <LinkedInScreen />;
}
