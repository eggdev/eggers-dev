import { BankImportScreen } from '@features/studio/screens/bank-import-screen';

import { mineGithubRepo } from '@/lib/studio/mine-github';

/** Wires the browser/native GitHub miner into `BankImportScreen` behind the lazy route chunk. */
export function BankImportPage({ roleId }: { readonly roleId?: string }) {
  return <BankImportScreen roleId={roleId} onMine={mineGithubRepo} />;
}
