import { useParams } from 'one';

import { afterBoot } from '@/lib/studio/after-boot';

/** One role, pushed from the bank. */
const RoleScreen = afterBoot(() => import('@features/studio/screens/role-screen'), 'RoleScreen');

export default function RoleRoute() {
  const { id } = useParams<{ id: string }>();
  return <RoleScreen id={id ?? ''} />;
}
