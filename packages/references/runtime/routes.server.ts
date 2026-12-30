import { Actors } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import * as PublicReferences from '@repo/references/contract/public-references';
import * as Contract from '@repo/references/contract/references';
import * as Sanitize from '@repo/references/contract/sanitize';
import * as ReferencesRepo from '@repo/references/repo/references';
import * as RequestsRepo from '@repo/references/repo/requests';
import * as IntroLimitService from '@repo/references/service/intro-limit';
import type { IntroLimit } from '@repo/references/service/intro-limit';
import * as ReferencesService from '@repo/references/service/references-service';
import * as BodyServer from '@repo/sync/service/body.server';
import * as SyncDb from '@repo/sync/service/database';
import * as Routes from '@repo/sync/service/routes';
import * as SessionEndedModule from '@repo/sync/types/session-ended';
import { Cause, Clock, Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

const noStore = { 'cache-control': 'no-store' };
const privateNoStore = { 'cache-control': 'private, no-store' };

const refusal = (status: number, reason: string, headers: globalThis.Record<string, string> = {}) =>
  HttpServerResponse.jsonUnsafe({ reason }, { status, headers: { ...noStore, ...headers } });

/**
 * Public read of work references: returns ONLY `{ id, name, title, employer }`
 * for each reference. Private reference emails never leave the server here.
 */
export const readPublicReferencesRoute = Routes.defineRoute(
  Contract.readPublicReferences,
  (request) =>
    Effect.gen(function* () {
      const organizationId = yield* (yield* Owner).organizationOf(request.headers);
      const rows = yield* ReferencesRepo.listReferences(yield* SyncDb.Database, organizationId);
      const references = rows.map((row) => PublicReferences.publicReferenceOf(row));
      return HttpServerResponse.jsonUnsafe({ references }, { headers: noStore });
    }),
);

type RequestRouteOptions = {
  readonly windows: IntroLimit;
};

/**
 * Public introduction request submission route with injectable rate limiter.
 * Validates both email addresses, strips HTML/control chars, enforces length
 * caps, rate-limits per visitor & overall, and queues a `pending` record.
 * Never sends email and never invokes an LLM.
 */
export function requestIntroductionRouteWith({ windows }: RequestRouteOptions) {
  return Routes.defineRoute(Contract.requestIntroduction, (request) =>
    Effect.gen(function* () {
      const text = yield* BodyServer.boundedText(request);
      if (text === 'too-large') {
        return refusal(413, 'The request is too large. Shorten your note and try again.');
      }
      const parsed = Routes.bodyOf(Contract.requestIntroduction, text);
      if (parsed === undefined) {
        return refusal(
          400,
          `Enter your name, a valid email address, and a note of at most ${Sanitize.referencesLimits.contextMessage} characters.`,
        );
      }
      const checked = Sanitize.validateIntroRequest(parsed);
      if (!checked.ok) {
        return refusal(400, checked.problem);
      }
      const now = yield* Clock.currentTimeMillis;
      const db = yield* SyncDb.Database;
      const visitorKey = IntroLimitService.visitorOf(request.headers);
      const verdict = yield* windows.take(db, visitorKey, now);
      if (!verdict.taken) {
        return refusal(
          429,
          verdict.who === 'visitor'
            ? 'You have sent several introduction requests recently. Try again later.'
            : 'Too many introduction requests are coming in right now. Try again later.',
          { 'retry-after': String(verdict.retryAfterSeconds) },
        );
      }
      const organizationId = yield* (yield* Owner).organizationOf(request.headers);
      const reference = yield* ReferencesRepo.findReference(
        db,
        organizationId,
        checked.value.referenceId,
      );
      if (!reference) {
        return refusal(404, 'That reference is not available. Choose a listed reference.');
      }
      const validReferenceEmail = Sanitize.validateEmail(reference.email);
      if (!validReferenceEmail) {
        return refusal(
          422,
          'Introductions for this reference are not configured yet. Try another reference.',
        );
      }
      const created = yield* RequestsRepo.createIntroRequest(db, {
        organizationId,
        referenceId: reference.id,
        requesterName: checked.value.requesterName,
        requesterEmail: checked.value.requesterEmail,
        requesterCompanyRole: checked.value.requesterCompanyRole,
        contextMessage: checked.value.contextMessage,
        createdAt: new Date(now),
      });
      return HttpServerResponse.jsonUnsafe(
        {
          id: created.id,
          status: created.status,
          referenceId: reference.id,
          referenceName: reference.name,
        },
        { status: 201, headers: noStore },
      );
    }),
  );
}

/** Public introduction request route using the default SQLite sliding-window limiter. */
export const requestIntroductionRoute = requestIntroductionRouteWith({
  windows: IntroLimitService.introLimit(),
});

function finiteNumberOf(params: URLSearchParams, field: string): number | undefined {
  const raw = params.get(field);
  if (raw === null || raw.trim() === '') {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * Owner-authenticated read of queued introduction requests and fixed canned
 * email drafts at `GET /studio/query/references/requests`.
 */
export const queryIntroRequestsRoute = Routes.defineRoute(Contract.queryIntroRequests, (request) =>
  Effect.gen(function* () {
    const actors = yield* Actors;
    const actor = yield* actors
      .fromHeaders(request.headers)
      .pipe(
        Effect.catchCause((cause) =>
          Cause.squash(cause) instanceof SessionEndedModule.SessionEnded
            ? Effect.succeed(null)
            : Effect.failCause(cause),
        ),
      );
    if (!actor) {
      return HttpServerResponse.jsonUnsafe(
        { reason: 'Owner session required.' },
        { status: 401, headers: privateNoStore },
      );
    }
    const db = yield* SyncDb.Database;
    const { searchParams } = new URL(request.url, 'http://studio.local');
    const rawStatus = searchParams.get('status');
    const status = PublicReferences.introRequestStatusFilters.find((value) => value === rawStatus);
    const body = yield* ReferencesService.listIntroductionRequests(db, actor.organizationId, {
      status,
      limit: finiteNumberOf(searchParams, 'limit'),
    });
    return HttpServerResponse.jsonUnsafe(body, { headers: privateNoStore });
  }),
);
