import { Actors } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import { ServiceTokens } from '@repo/identity/service/service-tokens';
import type { Actor } from '@repo/identity/types/actor';
import { ServiceTokenRefused } from '@repo/identity/types/service-token-refused';
import { Effect, Layer } from 'effect';

/** The actor of a test that names no other one. */
export const testActor: Actor = { userId: 'user-test', organizationId: 'org-test' };

/**
 * Actors for tests: `x-dev-user-id` picks the user, and every other
 * connection is `actor`.
 */
export function ActorsTest(actor: Actor = testActor) {
  return Layer.succeed(Actors)({
    fromHeaders: (headers) =>
      Effect.succeed({
        userId: headers['x-dev-user-id'] ?? actor.userId,
        organizationId: headers['x-dev-organization-id'] ?? actor.organizationId,
      }),
  });
}

/** The owner for tests: `x-dev-organization-id` picks the organization, else that of `actor`. */
export function OwnerTest(actor: Actor = testActor) {
  return Layer.succeed(Owner)({
    organizationOf: (headers) =>
      Effect.succeed(headers['x-dev-organization-id'] ?? actor.organizationId),
  });
}

/**
 * Machine callers for tests: a request whose `x-test-service-token` header
 * names the scope is `actor`, or the organization of `x-dev-organization-id`.
 * Any other request is refused, as a token of another client is.
 */
export function ServiceTokensTest(actor: Actor = testActor) {
  return Layer.succeed(ServiceTokens)({
    actorFor: (headers, scope) =>
      headers['x-test-service-token'] === scope
        ? Effect.succeed({
            userId: actor.userId,
            organizationId: headers['x-dev-organization-id'] ?? actor.organizationId,
          })
        : Effect.fail(new ServiceTokenRefused({ reason: 'refused' })),
  });
}
