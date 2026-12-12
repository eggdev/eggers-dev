import { afterBoot } from '@/lib/studio/after-boot';

const CompaniesPage = afterBoot(() => import('@/lib/studio/companies-page'), 'CompaniesPage');

export default function CompaniesRoute() {
  return <CompaniesPage />;
}
