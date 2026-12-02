import { afterBoot } from '@/lib/studio/after-boot';

/** The owner's schools and certifications, pushed from the bank. */
const CredentialsScreen = afterBoot(
  () => import('@features/studio/screens/credentials-screen'),
  'CredentialsScreen',
);

export default function CredentialsRoute() {
  return <CredentialsScreen />;
}
