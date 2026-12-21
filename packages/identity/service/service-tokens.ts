import type { RequestHeaders } from '@repo/identity/service/actors';
import type { Actor } from '@repo/identity/types/actor';
import type { ServiceTokenRefused } from '@repo/identity/types/service-token-refused';
import { Context } from 'effect';
import type { Effect } from 'effect';

/**
 * The machine callers of the API, each one narrowed to one route. A
 * Cloudflare Access service token carries no person: its Access token names
 * the token's client ID in `common_name`, and no email. `Actors` refuses such
 * a token on every socket and route. A route that a machine may call names
 * its scope here instead, and only the token configured for that scope gets
 * through, as the owner's organization.
 *
 * - `agent-stats`: the collector of `tools/agent-stats.ts`, on
 *   `POST /studio/agent-stats`.
 * - `bank-import`: the import of `tools/bank-import.ts`, on
 *   `POST /studio/bank-import`.
 * - `mcp`: the stdio bridge of `tools/mcp-bridge.ts`, on `POST /studio/mcp`.
 */
const serviceTokenScopes = ['agent-stats', 'bank-import', 'mcp'] as const;
export type ServiceTokenScope = (typeof serviceTokenScopes)[number];

/** Finds the actor of a machine request for one scope, or refuses it. */
export class ServiceTokens extends Context.Service<
  ServiceTokens,
  {
    readonly actorFor: (
      headers: RequestHeaders,
      scope: ServiceTokenScope,
    ) => Effect.Effect<Actor, ServiceTokenRefused>;
  }
>()('identity/ServiceTokens') {}
