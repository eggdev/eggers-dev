import { afterBoot } from '@/lib/studio/after-boot';

/** The profile, which is always public. */
const ProfileScreen = afterBoot(
  () => import('@features/studio/screens/profile-screen'),
  'ProfileScreen',
);

export default function ProfileRoute() {
  return <ProfileScreen />;
}
