import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

/** The import of a bank-import block, pushed from the bank, or from a role with `?role=`. */
const BankImportPage = afterBoot(() => import('@/lib/studio/bank-import-page'), 'BankImportPage');

export default function BankImportRoute() {
  const { role } = useParams<{ role?: string }>();
  return <BankImportPage roleId={typeof role === 'string' && role !== '' ? role : undefined} />;
}
