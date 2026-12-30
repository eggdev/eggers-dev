import * as Chat from '@repo/chat/contract/chat';
import * as PublicChat from '@repo/chat/contract/public-chat';
import * as Conversations from '@repo/chat/repo/conversations';
import * as OwnerCookie from '@repo/chat/service/owner-cookie';
import { Actors } from '@repo/identity/service/actors';
import * as BodyServer from '@repo/sync/service/body.server';
import * as SyncDb from '@repo/sync/service/database';
import * as Routes from '@repo/sync/service/routes';
import * as SessionEndedModule from '@repo/sync/types/session-ended';
import { Cause, Clock, Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

const privateNoStore = { 'cache-control': 'private, no-store' };

/** Attaches the signed `eggers_owner` Set-Cookie header when an owner secret is configured. */
export function withOwnerCookieHeaders(
  base: globalThis.Record<string, string>,
  requestUrl: string,
  headers: Readonly<globalThis.Record<string, string | undefined>>,
  nowMs: number,
) {
  return Effect.gen(function* () {
    const secret = yield* OwnerCookie.resolveOwnerCookieSecret;
    if (!secret) {
      return base;
    }
    const cookie = yield* OwnerCookie.issueOwnerCookie(
      secret,
      nowMs,
      OwnerCookie.isSecureCookieUrl(requestUrl, headers),
    );
    return { ...base, 'set-cookie': cookie };
  });
}

function ownerActorOf(headers: Readonly<globalThis.Record<string, string | undefined>>) {
  return Effect.flatMap(Actors, (actors) =>
    actors
      .fromHeaders(headers)
      .pipe(
        Effect.catchCause((cause) =>
          Cause.squash(cause) instanceof SessionEndedModule.SessionEnded
            ? Effect.succeed(null)
            : Effect.failCause(cause),
        ),
      ),
  );
}

function finiteNumberOf(params: URLSearchParams, field: string): number | undefined {
  const raw = params.get(field);
  if (raw === null || raw.trim() === '') {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * Recent public chat turns and summary counts for the owner's Visitors screen.
 * Authenticated with the same `Actors` session check as `/studio/query/*`.
 */
export const queryVisitorsRoute = Routes.defineRoute(Chat.queryVisitors, (request) =>
  Effect.gen(function* () {
    const actor = yield* ownerActorOf(request.headers);
    if (!actor) {
      return HttpServerResponse.jsonUnsafe(
        { reason: 'Owner session required.' },
        { status: 401, headers: privateNoStore },
      );
    }
    const nowMs = yield* Clock.currentTimeMillis;
    const db = yield* SyncDb.Database;
    const { searchParams: params } = new URL(request.url, 'http://studio.local');
    const rawFilter = params.get('filter');
    const filter = PublicChat.visitorChatFilters.find((value) => value === rawFilter);
    const includeOwnerParam = params.get('includeOwner');
    const includeOwner = includeOwnerParam === '1' || includeOwnerParam === 'true';
    const body = yield* Conversations.listPublicTurns(db, actor.organizationId, {
      filter,
      includeOwner,
      sinceMs: finiteNumberOf(params, 'sinceMs'),
      limit: finiteNumberOf(params, 'limit'),
    });
    const headers = yield* withOwnerCookieHeaders(
      privateNoStore,
      request.originalUrl,
      request.headers,
      nowMs,
    );
    return HttpServerResponse.jsonUnsafe(body, { headers });
  }),
);

/**
 * Marks all turns of a visitor (or one turn) as owner-test traffic or as a real visitor.
 */
export const markVisitorOwnerRoute = Routes.defineRoute(Chat.markVisitorOwner, (request) =>
  Effect.gen(function* () {
    const actor = yield* ownerActorOf(request.headers);
    if (!actor) {
      return HttpServerResponse.jsonUnsafe(
        { reason: 'Owner session required.' },
        { status: 401, headers: privateNoStore },
      );
    }
    const text = yield* BodyServer.boundedText(request);
    if (text === 'too-large') {
      return HttpServerResponse.jsonUnsafe(
        { reason: 'Request body is too large.' },
        { status: 413, headers: privateNoStore },
      );
    }
    const body = Routes.bodyOf(Chat.markVisitorOwner, text);
    const visitor = body?.visitor?.trim() ?? '';
    const turnId = body?.turnId?.trim() ?? '';
    if (!body || (!visitor && !turnId)) {
      return HttpServerResponse.jsonUnsafe(
        { reason: 'Provide a visitor or turnId alongside isOwner.' },
        { status: 400, headers: privateNoStore },
      );
    }
    const db = yield* SyncDb.Database;
    const updated = yield* Conversations.setVisitorOwner(db, actor.organizationId, {
      ...(visitor ? { visitor } : {}),
      ...(turnId ? { turnId } : {}),
      isOwner: body.isOwner,
    });
    return HttpServerResponse.jsonUnsafe({ updated }, { headers: privateNoStore });
  }),
);
