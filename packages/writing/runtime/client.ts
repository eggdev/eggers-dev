import * as Define from '@repo/sync/contract/define';
import * as Contract from '@repo/writing/contract/writing';

/**
 * The client half of the writing package: its contract and the local change of
 * each command that shows at once. A command with `waits: 'local'` and no local
 * change here does not compile. The client apps list it in `packages`.
 */
export const writingClient = Define.clientPackage(Contract.writingContract, []);
