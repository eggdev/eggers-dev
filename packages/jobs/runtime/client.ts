import {
  addCompanyLocal,
  addContactLocal,
  addJobLocal,
  deleteJobLocal,
  editApplicationLocal,
  editCompanyLocal,
  editContactLocal,
  editJobLocal,
  editPreferencesLocal,
  removeCompanyLocal,
  removeContactLocal,
  setSourceLocal,
  setStageLocal,
} from '@repo/jobs/commands/jobs';
import { jobsContract } from '@repo/jobs/contract/jobs';
import { clientPackage } from '@repo/sync/contract/define';

/**
 * The client half of the jobs package: its contract and the local change of
 * each command that shows at once. A command with `waits: 'local'` and no local
 * change here does not compile. LinkedIn edits and writes wait for the server
 * and reach the client through the contract. The client apps list it in `packages`.
 */
export const jobsClient = clientPackage(jobsContract, [
  addCompanyLocal,
  editCompanyLocal,
  removeCompanyLocal,
  editPreferencesLocal,
  addJobLocal,
  editJobLocal,
  setStageLocal,
  deleteJobLocal,
  editApplicationLocal,
  addContactLocal,
  editContactLocal,
  removeContactLocal,
  setSourceLocal,
]);
