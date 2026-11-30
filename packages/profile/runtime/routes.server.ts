import { Owner } from '@repo/identity/service/owner';
import { publicProfileOf } from '@repo/profile/contract/checks';
import { readPublicProfile } from '@repo/profile/contract/profile';
import { findProfile, toRecord } from '@repo/profile/repo/profile';
import { Database } from '@repo/sync/service/database';
import { defineRoute } from '@repo/sync/service/routes';
import { Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

/**
 * The public read of the profile. Anyone may call it, so it only reads, and
 * it answers only the fields of `publicProfileOf`: no ID, no voice and no
 * sync data. The time of the last edit is public: the sitemap says it. Before the first edit, `profile` is null. No shared cache
 * keeps the answer, so the next read sees the next edit.
 */
export const readPublicProfileRoute = defineRoute(readPublicProfile, (request) =>
  Effect.gen(function* () {
    const organizationId = yield* (yield* Owner).organizationOf(request.headers);
    const row = yield* findProfile(yield* Database, organizationId);
    return HttpServerResponse.jsonUnsafe(
      { profile: row ? publicProfileOf(toRecord(row)) : null },
      { headers: { 'cache-control': 'no-store' } },
    );
  }),
);
