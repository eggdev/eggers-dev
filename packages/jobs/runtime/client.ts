import * as Jobs from '@repo/jobs/commands/jobs';
import * as JobsModule from '@repo/jobs/contract/jobs';
import * as Define from '@repo/sync/contract/define';

/**
 * The client half of the jobs package: its contract and the local change of
 * each command that shows at once. A command with `waits: 'local'` and no local
 * change here does not compile. LinkedIn edits and writes wait for the server
 * and reach the client through the contract. The client apps list it in `packages`.
 */
export const jobsClient = Define.clientPackage(JobsModule.jobsContract, [
  Jobs.addCompanyLocal,
  Jobs.editCompanyLocal,
  Jobs.removeCompanyLocal,
  Jobs.editPreferencesLocal,
  Jobs.setSourceLocal,
]);
