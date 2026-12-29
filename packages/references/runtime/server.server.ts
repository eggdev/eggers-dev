import { addReferenceServer } from '@repo/references/commands/add-reference.server';
import { editReferenceServer } from '@repo/references/commands/edit-reference.server';
import { removeReferenceServer } from '@repo/references/commands/remove-reference.server';
import { setIntroStatusServer } from '@repo/references/commands/set-intro-status.server';
import * as Contract from '@repo/references/contract/references';
import { migrations } from '@repo/references/repo/migrations';
import * as RoutesServer from '@repo/references/runtime/routes.server';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';
import * as ServerPackage from '@repo/sync/service/server-package.server';

/** Runs the SQL migrations of the references tables. */
export function migrateReferences(db: SqlDatabase) {
  return Migrations.migratePackage(db, 'references', migrations);
}

/**
 * The server half of the references package: owner commands, public read/request
 * routes, owner queue query route, and SQLite migrations. Never sends email.
 */
export const referencesServer = ServerPackage.serverPackage(Contract.referencesContract, {
  changes: [addReferenceServer, editReferenceServer, removeReferenceServer, setIntroStatusServer],
  jobs: [],
  routes: [
    RoutesServer.readPublicReferencesRoute,
    RoutesServer.requestIntroductionRoute,
    RoutesServer.queryIntroRequestsRoute,
  ],
  migrate: migrateReferences,
});
