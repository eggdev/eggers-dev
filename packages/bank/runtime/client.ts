import {
  acceptSuggestionLocal,
  addCertificationLocal,
  addEducationLocal,
  addFactLocal,
  addProjectLocal,
  addRoleLocal,
  addTechnologyLocal,
  confirmTechnologyLocal,
  deleteCertificationLocal,
  deleteEducationLocal,
  deleteFactLocal,
  deleteProjectLocal,
  deleteRoleLocal,
  dismissSuggestionLocal,
  dismissTechnologyLocal,
  editCertificationLocal,
  editEducationLocal,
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
  addEducationLocal,
  editEducationLocal,
  deleteEducationLocal,
  addCertificationLocal,
  editCertificationLocal,
  deleteCertificationLocal,
  acceptSuggestionLocal,
  dismissSuggestionLocal,
]);
