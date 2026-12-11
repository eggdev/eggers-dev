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
import { bankContract } from '@repo/bank/contract/bank';
import { findTechnologiesOf } from '@repo/bank/jobs/find-technologies';
import { suggestWordings } from '@repo/bank/jobs/suggest-wording';
import { migrations } from '@repo/bank/repo/migrations';
import {
  importBankBlockRoute,
  mineGithubRepoRoute,
  readPublicBankRoute,
  uploadAgentStatsRoute,
} from '@repo/bank/runtime/routes.server';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { migratePackage } from '@repo/sync/service/migrations';
import { serverPackage } from '@repo/sync/service/server-package.server';

/** Runs the migrations of the bank tables. drizzle-kit writes them. */
export function migrateBank(db: DrizzleDatabase) {
  return migratePackage(db, 'bank', migrations);
}

/**
 * The server half of the bank package: the server change of each command, its
 * jobs, its HTTP routes and its migrations. A command with no server change here, or a
 * declared job or route with no code, does not compile. The server app lists it in
 * `packages`.
 */
export const bankServer = serverPackage(bankContract, {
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
  jobs: [findTechnologiesOf, suggestWordings],
  routes: [readPublicBankRoute, uploadAgentStatsRoute, importBankBlockRoute, mineGithubRepoRoute],
  migrate: migrateBank,
});
