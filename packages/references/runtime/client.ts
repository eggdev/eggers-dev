import * as Local from '@repo/references/commands/references';
import * as Contract from '@repo/references/contract/references';
import * as Define from '@repo/sync/contract/define';

/**
 * The client half of the references package: its contract and local changes
 * for owner-managed references.
 */
export const referencesClient = Define.clientPackage(Contract.referencesContract, [
  Local.addReferenceLocal,
  Local.editReferenceLocal,
  Local.removeReferenceLocal,
]);
