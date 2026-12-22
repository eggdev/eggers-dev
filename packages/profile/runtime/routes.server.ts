import { Owner } from '@repo/identity/service/owner';
import * as Checks from '@repo/profile/contract/checks';
import * as ProfileContract from '@repo/profile/contract/profile';
import * as ProfileRepo from '@repo/profile/repo/profile';
import * as SyncDb from '@repo/sync/service/database';
import * as Routes from '@repo/sync/service/routes';
import { Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

/**
 * The public read of the profile. Anyone may call it, so it only reads, and
 * it answers only the fields of `publicProfileOf`: no ID, no voice and no
 * sync data. The time of the last edit is public: the sitemap says it. Before the first edit, `profile` is null. No shared cache
 * keeps the answer, so the next read sees the next edit.
 */
export const readPublicProfileRoute = Routes.defineRoute(
  ProfileContract.readPublicProfile,
  (request) =>
    Effect.gen(function* () {
      const organizationId = yield* (yield* Owner).organizationOf(request.headers);
      const row = yield* ProfileRepo.findProfile(yield* SyncDb.Database, organizationId);
      return HttpServerResponse.jsonUnsafe(
        { profile: row ? Checks.publicProfileOf(ProfileRepo.toRecord(row)) : null },
        { headers: { 'cache-control': 'no-store' } },
      );
    }),
);
