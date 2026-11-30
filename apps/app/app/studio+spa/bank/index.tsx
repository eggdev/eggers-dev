import { afterBoot } from '@/lib/studio/after-boot';

/** The knowledge bank: roles, then projects. */
const BankScreen = afterBoot(() => import('@features/studio/screens/bank-screen'), 'BankScreen');

export default function BankRoute() {
  return <BankScreen />;
}
