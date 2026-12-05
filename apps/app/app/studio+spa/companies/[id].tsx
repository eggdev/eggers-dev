import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

const CompanyScreen = afterBoot(() => import('@/lib/studio/company-page'), 'CompanyPage');

export default function CompanyRoute() {
  const { id } = useParams<{ id: string }>();
  return <CompanyScreen key={id} id={id ?? ''} />;
}
