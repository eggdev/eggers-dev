import { Actors } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import type { RouteDeclaration } from '@repo/sync/contract/route';
import * as SyncDb from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Routes from '@repo/sync/service/routes';
import * as Ended from '@repo/sync/types/session-ended';
import * as Expired from '@repo/sync/types/session-expired';
import * as Contract from '@repo/writing/contract/writing';
import * as Post from '@repo/writing/repo/post';
import { Cause, Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

const publicHeaders = { 'cache-control': 'no-store' };
const studioHeaders = { 'cache-control': 'private, no-store' };

function lastSegment(url: URL) {
  try {
    return decodeURIComponent(url.pathname.split('/').at(-1) ?? '');
  } catch {
    // Malformed percent escapes cannot identify a stored post.
    return '';
  }
}

function queryRoute<const Name extends string, A, E>(
  declaration: RouteDeclaration<Name>,
  read: (db: SqlDatabase, org: string, url: URL) => Effect.Effect<A | null, E>,
  studio: boolean,
) {
  const headers = studio ? studioHeaders : publicHeaders;
  return Routes.defineRoute(declaration, (request) =>
    Effect.gen(function* () {
      let organizationId: string;
      if (studio) {
        const actors = yield* Actors;
        const actor = yield* actors.fromHeaders(request.headers).pipe(
          Effect.catchCause((cause) => {
            const failure = Cause.squash(cause);
            return failure instanceof Ended.SessionEnded ||
              failure instanceof Expired.SessionExpired
              ? Effect.succeed(null)
              : Effect.failCause(cause);
          }),
        );
        if (!actor) {
          return HttpServerResponse.jsonUnsafe(
            { reason: 'Owner session required.' },
            { status: 401, headers },
          );
        }
        ({ organizationId } = actor);
      } else {
        organizationId = yield* (yield* Owner).organizationOf(request.headers);
      }
      const db = yield* SyncDb.Database;
      const body = yield* read(db, organizationId, new URL(request.url, 'http://studio.local'));
      return body === null
        ? HttpServerResponse.jsonUnsafe({ reason: 'Post not found.' }, { status: 404, headers })
        : HttpServerResponse.jsonUnsafe(body, { headers });
    }),
  );
}

const publishedPosts = queryRoute(
  Contract.readPublishedPosts,
  (db, org, url) => {
    const requested = Number(url.searchParams.get('limit'));
    const limit = Number.isSafeInteger(requested) && requested > 0 ? requested : -1;
    return Post.listPublished(db, org, limit).pipe(Effect.map((posts) => ({ posts })));
  },
  false,
);

const publishedPost = queryRoute(
  Contract.readPublishedPost,
  (db, org, url) =>
    Post.findPublished(db, org, lastSegment(url)).pipe(
      Effect.map((post) => (post ? { post } : null)),
    ),
  false,
);

const studioPosts = queryRoute(
  Contract.queryPosts,
  (db, org) => Post.listStudio(db, org).pipe(Effect.map((posts) => ({ posts }))),
  true,
);

const studioPost = queryRoute(
  Contract.queryPost,
  (db, org, url) =>
    Post.findStudio(db, org, lastSegment(url)).pipe(Effect.map((post) => (post ? { post } : null))),
  true,
);

export const writingRoutes = [publishedPosts, publishedPost, studioPosts, studioPost];
