import { acceptSuggestionServer } from '@repo/bank/commands/accept-suggestion.server';
import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { confirmTechnologyServer } from '@repo/bank/commands/confirm-technology.server';
import { deleteCertificationServer } from '@repo/bank/commands/delete-certification.server';
import { deleteEducationServer } from '@repo/bank/commands/delete-education.server';
import { deleteFactServer } from '@repo/bank/commands/delete-fact.server';
import { deleteProjectServer } from '@repo/bank/commands/delete-project.server';
import { deleteRoleServer } from '@repo/bank/commands/delete-role.server';
import { dismissSuggestionServer } from '@repo/bank/commands/dismiss-suggestion.server';
import { dismissTechnologyServer } from '@repo/bank/commands/dismiss-technology.server';
import { editCertificationServer } from '@repo/bank/commands/edit-certification.server';
import { editEducationServer } from '@repo/bank/commands/edit-education.server';
import { editFactServer } from '@repo/bank/commands/edit-fact.server';
import { editProjectServer } from '@repo/bank/commands/edit-project.server';
import { editRoleServer } from '@repo/bank/commands/edit-role.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import { removeTechnologyServer } from '@repo/bank/commands/remove-technology.server';
import { suggestWordingServer } from '@repo/bank/commands/suggest-wording.server';
import * as Bank from '@repo/bank/contract/bank';
import * as FindTechnologies from '@repo/bank/jobs/find-technologies';
import * as SuggestWording from '@repo/bank/jobs/suggest-wording';
import { migrations } from '@repo/bank/repo/migrations';
import * as Routes from '@repo/bank/runtime/routes.server';
import type * as SyncDb from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';
import * as ServerPackage from '@repo/sync/service/server-package.server';

/** Runs the bundled migrations of the bank tables. */
export function migrateBank(db: SyncDb.SqlDatabase) {
  return Migrations.migratePackage(db, 'bank', migrations);
}

/**
 * The server half of the bank package: the server change of each command, its
 * jobs, its HTTP routes and its migrations. A command with no server change here, or a
 * declared job or route with no code, does not compile. The server app lists it in
 * `packages`.
 */
export const bankServer = ServerPackage.serverPackage(Bank.bankContract, {
  changes: [
    addRoleServer,
    editRoleServer,
    deleteRoleServer,
    addProjectServer,
    editProjectServer,
    deleteProjectServer,
    addFactServer,
    editFactServer,
    deleteFactServer,
    markPrivateServer,
    addTechnologyServer,
    confirmTechnologyServer,
    dismissTechnologyServer,
    removeTechnologyServer,
    addEducationServer,
    editEducationServer,
    deleteEducationServer,
    addCertificationServer,
    editCertificationServer,
    deleteCertificationServer,
    suggestWordingServer,
    acceptSuggestionServer,
    dismissSuggestionServer,
  ],
  jobs: [FindTechnologies.findTechnologiesOf, SuggestWording.suggestWordings],
  routes: [
    Routes.readPublicBankRoute,
    Routes.uploadAgentStatsRoute,
    Routes.importBankBlockRoute,
    Routes.mineGithubRepoRoute,
  ],
  migrate: migrateBank,
});
