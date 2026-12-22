import { editProfileLocal } from '@repo/profile/commands/edit-profile';
import * as ProfileContract from '@repo/profile/contract/profile';
import * as Define from '@repo/sync/contract/define';

/**
 * The client half of the profile package: its contract and the local change of
 * each command that shows at once. A command with `waits: 'local'` and no local
 * change here does not compile. The client apps list it in `packages`.
 */
export const profileClient = Define.clientPackage(ProfileContract.profileContract, [
  editProfileLocal,
]);
