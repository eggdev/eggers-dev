import { afterBoot } from '@/lib/studio/after-boot';

const CompaniesScreen = afterBoot(
  () => import('@features/studio/screens/companies-screen'),
  'CompaniesScreen',
);

export default function CompaniesRoute() {
  return <CompaniesScreen />;
}
