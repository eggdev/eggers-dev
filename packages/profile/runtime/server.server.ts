import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import * as ProfileContract from '@repo/profile/contract/profile';
import { migrations } from '@repo/profile/repo/migrations';
import { readPublicProfileRoute } from '@repo/profile/runtime/routes.server';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';
import * as ServerPackageServer from '@repo/sync/service/server-package.server';

/** Runs the migrations of the profile tables. */
export function migrateProfile(db: SqlDatabase) {
  return Migrations.migratePackage(db, 'profile', migrations);
}

/**
 * The server half of the profile package: the server change of each command, its
 * jobs, its HTTP routes and its migrations. A command with no server change here, or a
 * declared job or route with no code, does not compile. The server app lists it in
 * `packages`.
 */
export const profileServer = ServerPackageServer.serverPackage(ProfileContract.profileContract, {
  changes: [editProfileServer],
  jobs: [],
  routes: [readPublicProfileRoute],
  migrate: migrateProfile,
});
