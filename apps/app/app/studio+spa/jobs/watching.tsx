import { afterBoot } from '@/lib/studio/after-boot';

/** The watched companies and the preferences, pushed from the Jobs list. */
const WatchingScreen = afterBoot(
  () => import('@features/studio/screens/watching-screen'),
  'WatchingScreen',
);

export default function WatchingRoute() {
  return <WatchingScreen />;
}
