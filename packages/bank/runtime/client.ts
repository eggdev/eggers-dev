import * as BankChanges from '@repo/bank/commands/bank';
import * as Bank from '@repo/bank/contract/bank';
import * as Contract from '@repo/sync/contract/define';

/**
 * The client half of the bank package: its contract and the local change of
 * each command that shows at once. A command with `waits: 'local'` and no local
 * change here does not compile. The client apps list it in `packages`.
 */
export const bankClient = Contract.clientPackage(Bank.bankContract, [
  BankChanges.addRoleLocal,
  BankChanges.editRoleLocal,
  BankChanges.deleteRoleLocal,
  BankChanges.addProjectLocal,
  BankChanges.editProjectLocal,
  BankChanges.deleteProjectLocal,
  BankChanges.addFactLocal,
  BankChanges.editFactLocal,
  BankChanges.deleteFactLocal,
  BankChanges.addTechnologyLocal,
  BankChanges.confirmTechnologyLocal,
  BankChanges.dismissTechnologyLocal,
  BankChanges.removeTechnologyLocal,
  BankChanges.addEducationLocal,
  BankChanges.editEducationLocal,
  BankChanges.deleteEducationLocal,
  BankChanges.addCertificationLocal,
  BankChanges.editCertificationLocal,
  BankChanges.deleteCertificationLocal,
  BankChanges.acceptSuggestionLocal,
  BankChanges.dismissSuggestionLocal,
]);
