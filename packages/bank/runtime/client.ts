import {
  addFactLocal,
  addProjectLocal,
  addRoleLocal,
  addTechnologyLocal,
  confirmTechnologyLocal,
  deleteFactLocal,
  deleteProjectLocal,
  deleteRoleLocal,
  dismissTechnologyLocal,
  editFactLocal,
  editProjectLocal,
  editRoleLocal,
  removeTechnologyLocal,
} from '@repo/bank/commands/bank';
import { bankContract } from '@repo/bank/contract/bank';
import { clientPackage } from '@repo/sync/contract/define';

/**
 * The client half of the bank package: its contract and the local change of
 * each command that shows at once. A command with `waits: 'local'` and no local
 * change here does not compile. The client apps list it in `packages`.
 */
export const bankClient = clientPackage(bankContract, [
  addRoleLocal,
  editRoleLocal,
  deleteRoleLocal,
  addProjectLocal,
  editProjectLocal,
  deleteProjectLocal,
  addFactLocal,
  editFactLocal,
  deleteFactLocal,
  addTechnologyLocal,
  confirmTechnologyLocal,
  dismissTechnologyLocal,
  removeTechnologyLocal,
]);
