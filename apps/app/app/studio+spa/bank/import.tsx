import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

/** The import of a bank-import block, pushed from the bank, or from a role with `?role=`. */
const BankImportScreen = afterBoot(
  () => import('@features/studio/screens/bank-import-screen'),
  'BankImportScreen',
);

export default function BankImportRoute() {
  const { role } = useParams<{ role?: string }>();
  return <BankImportScreen roleId={typeof role === 'string' && role !== '' ? role : undefined} />;
}
