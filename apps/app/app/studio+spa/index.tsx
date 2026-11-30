import { afterBoot } from '@/lib/studio/after-boot';

/** Home: the conversation with the studio. */
const HomeScreen = afterBoot(() => import('@features/studio/screens/home-screen'), 'HomeScreen');

export default function HomeRoute() {
  return <HomeScreen />;
}
