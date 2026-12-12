import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

const CompaniesPage = afterBoot(() => import('@/lib/studio/companies-page'), 'CompaniesPage');

export default function CompaniesRoute() {
  const { view } = useParams<{ view?: string }>();
  return <CompaniesPage initialView={view === 'jobs' ? 'jobs' : 'companies'} />;
}
