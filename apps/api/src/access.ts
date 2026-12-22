import { Actors } from '@repo/identity/service/actors';
import type { RequestHeaders } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import { ServiceTokens } from '@repo/identity/service/service-tokens';
import type { ServiceTokenScope } from '@repo/identity/service/service-tokens';
import type { Actor } from '@repo/identity/types/actor';
import { ServiceTokenRefused } from '@repo/identity/types/service-token-refused';
import * as SessionEnded2 from '@repo/sync/types/session-ended';
import * as SessionExpired2 from '@repo/sync/types/session-expired';
import { Config, Effect, Layer, Option } from 'effect';
import { createRemoteJWKSet, customFetch, errors, jwtVerify } from 'jose';
import type { FetchImplementation, JWTVerifyGetKey } from 'jose';

type EdgeCache = {
  readonly match: (request: Request | string) => Promise<Response | undefined>;
  readonly put: (request: Request | string, response: Response) => Promise<void>;
};

function isEdgeCache(value: unknown): value is EdgeCache {
  return (
    typeof value === 'object' &&
    value !== null &&
    'match' in value &&
    typeof value.match === 'function' &&
    'put' in value &&
    typeof value.put === 'function'
  );
}

function getEdgeCache(): EdgeCache | undefined {
  const cachesValue: unknown = Reflect.get(globalThis, 'caches');
  if (typeof cachesValue !== 'object' || cachesValue === null || !('default' in cachesValue)) {
    return undefined;
  }
  return isEdgeCache(cachesValue.default) ? cachesValue.default : undefined;
}

const jwksCacheMaxAgeSeconds = 600;
const jwksResolvers = new Map<string, JWTVerifyGetKey>();

function sharedRemoteJWKSet(url: URL): JWTVerifyGetKey {
  const key = url.toString();
  const existing = jwksResolvers.get(key);
  if (existing) {
    return existing;
  }
  let initialFetch = true;
  const edgeFetch: FetchImplementation = async (resource, options) => {
    const cache = getEdgeCache();
    const useCache = initialFetch && cache !== undefined;
    initialFetch = false;
    if (useCache) {
      try {
        const hit = await cache.match(resource);
        if (hit?.ok) {
          return hit;
        }
      } catch {
        // Ignore cache read failures and fetch fresh JWKS.
      }
    }
    const response = await fetch(resource, options);
    if (cache && response.ok) {
      try {
        const body = await response.clone().text();
        await cache.put(
          resource,
          new Response(body, {
            status: 200,
            headers: {
              'content-type': 'application/json',
              'cache-control': `public, max-age=${jwksCacheMaxAgeSeconds}`,
            },
          }),
        );
      } catch {
        // Ignore cache write failures; return the fetched JWKS response.
      }
    }
    return response;
  };
  const resolver = createRemoteJWKSet(url, { [customFetch]: edgeFetch });
  jwksResolvers.set(key, resolver);
  return resolver;
}

/**
 * The settings of the Cloudflare Access application in front of the studio.
 * The deployed image reads each one from the API Worker's secrets. See
 * docs/contributing/setup/deploy.md#cloudflare-access.
 */
const accessSettings = Config.all({
  /** The team domain, `<team>.cloudflareaccess.com` or `https://<team>.cloudflareaccess.com`. Zero Trust > Settings shows it. */
  teamDomain: Config.String('ACCESS_TEAM_DOMAIN'),
  /** The Application Audience (AUD) tag of the studio application, from its overview page. */
  audience: Config.String('ACCESS_AUD'),
  /** The one email that the application's policy allows: the owner's. */
  ownerEmail: Config.String('ACCESS_OWNER_EMAIL'),
});

export type AccessSettings = Config.Success<typeof accessSettings>;

/**
 * The one actor of production. The product has one owner and no tenants, so
 * each studio request that Access lets through acts as this actor, in this
 * organization.
 */
export const owner: Actor = { userId: 'owner', organizationId: 'owner' };

/** The header that Cloudflare Access adds to each request that it lets through. */
const assertionHeader = 'cf-access-jwt-assertion';

/** The token belongs to someone other than the owner: the session ended, and the client signs out. */
const ended = () =>
  Effect.die(new SessionEnded2.SessionEnded({ code: SessionEnded2.sessionEndedCode }));

/** The owner's token is past its time: the client keeps its data and connects again, through Access. */
const expired = () =>
  Effect.die(new SessionExpired2.SessionExpired({ code: SessionExpired2.sessionExpiredCode }));

/** How far the clock of the API may stand from the clock of Access. */
const clockTolerance = '30s';

/**
 * The owner, when the request carries an Access token that the team signed
 * for the studio application, with the owner's email, and in its time.
 *
 * - A verified token of another email ends the session, so the sync server
 *   closes the socket with code 4401, and the client deletes its local data.
 * - The owner's token past its time closes the socket with code 4408, so the
 *   client keeps its data and unsent changes and connects again.
 * - Every other failure is a server fault, so no client deletes its data: no
 *   token, a token that does not verify, or keys of the team that cannot be
 *   read. The upgrade of the socket answers 500, and no command runs.
 */
export function ownerOf(settings: AccessSettings, keys: JWTVerifyGetKey, headers: RequestHeaders) {
  const token = headers[assertionHeader];
  if (token === undefined || token === '') {
    return Effect.die(new Error('The request carries no Cloudflare Access token.'));
  }
  return Effect.tryPromise({
    try: () =>
      jwtVerify(token, keys, {
        issuer: settings.teamDomain,
        audience: settings.audience,
        algorithms: ['RS256'],
        clockTolerance,
        requiredClaims: ['exp'],
      }),
    catch: (error) => error,
  }).pipe(
    Effect.matchEffect({
      onFailure: (error) => (error instanceof errors.JWTExpired ? expired() : Effect.die(error)),
      onSuccess: ({ payload }) =>
        typeof payload['email'] === 'string' &&
        payload['email'].toLowerCase() === settings.ownerEmail.toLowerCase()
          ? Effect.succeed(owner)
          : ended(),
    }),
  );
}

/**
 * The origin of the team domain. Zero Trust shows it as a bare host, such as
 * `team.cloudflareaccess.com`, so a value with no scheme gets `https://`. A
 * full URL keeps its scheme, and a trailing slash or path goes, so neither
 * breaks the issuer check.
 */
export function teamOrigin(domain: string): string {
  const value = domain.trim();
  return new URL(/^[a-z][a-z0-9+.-]*:\/\//iu.test(value) ? value : `https://${value}`).origin;
}

/**
 * The actors of production: the Access token is checked on each socket and
 * each call, so a request that goes around Access gets nothing. jose keeps
 * the team's keys, and fetches them again on a rotation.
 */
export const ActorsAccess = Layer.effect(Actors)(
  accessSettings.pipe(
    Effect.map((read) => {
      const settings = { ...read, teamDomain: teamOrigin(read.teamDomain) };
      const keys = sharedRemoteJWKSet(new URL('/cdn-cgi/access/certs', settings.teamDomain));
      return { fromHeaders: (headers: RequestHeaders) => ownerOf(settings, keys, headers) };
    }),
  ),
);

/** The owner of a visitor's request in production: the one organization. */
export const OwnerAccess = Layer.succeed(Owner)({
  organizationOf: () => Effect.succeed(owner.organizationId),
});

/**
 * The service token of each machine scope: the Access application that
 * guards its one route, and the client ID of the one token its policy lets
 * through. Each is optional, so an API with none set up keeps the route
 * closed. See docs/contributing/setup/deploy.md#the-agent-stats-token,
 * docs/contributing/setup/deploy.md#the-bank-import-token and
 * docs/contributing/setup/deploy.md#the-mcp-token.
 */
const serviceTokenSettings = Config.all({
  'agent-stats': Config.all({
    /** The Application Audience (AUD) tag of the Access application on `/studio/agent-stats`. */
    audience: Config.option(Config.String('ACCESS_AGENT_STATS_AUD')),
    /** The client ID of the service token of the collector, such as `abc123.access`. */
    clientId: Config.option(Config.String('ACCESS_AGENT_STATS_CLIENT_ID')),
  }),
  'bank-import': Config.all({
    /** The Application Audience (AUD) tag of the Access application on `/studio/bank-import`. */
    audience: Config.option(Config.String('ACCESS_BANK_IMPORT_AUD')),
    /** The client ID of the service token of the import, such as `abc123.access`. */
    clientId: Config.option(Config.String('ACCESS_BANK_IMPORT_CLIENT_ID')),
  }),
  mcp: Config.all({
    /** The Application Audience (AUD) tag of the Access application on `/studio/mcp`. */
    audience: Config.option(Config.String('ACCESS_MCP_AUD')),
    /** The client ID of the service token of the MCP bridge, such as `abc123.access`. */
    clientId: Config.option(Config.String('ACCESS_MCP_CLIENT_ID')),
  }),
} satisfies globalThis.Record<ServiceTokenScope, unknown>);

/** The audience and the client ID of one scope's token, or none when it is not set up. */
export type ServiceTokenSettings = {
  readonly teamDomain: string;
  readonly scopes: Readonly<
    Partial<
      globalThis.Record<ServiceTokenScope, { readonly audience: string; readonly clientId: string }>
    >
  >;
};

const refused = (reason: ServiceTokenRefused['reason']) =>
  Effect.fail(new ServiceTokenRefused({ reason }));

/**
 * Whether a failed verify is the team's keys that could not be read, such as
 * a timeout of the certs address, rather than a token that is wrong.
 */
const keysUnreadable = (error: unknown) =>
  error instanceof errors.JWKSTimeout ||
  error instanceof errors.JWKSInvalid ||
  !(error instanceof errors.JOSEError);

/**
 * The owner, when the request carries an Access token that the team signed
 * for the scope's own application, in its time, for the scope's service
 * token: `common_name` is its client ID and the token names no email. A
 * person's token, the token of another client, or a token of another
 * application is refused, so the service token reaches this one route and
 * no other: `ownerOf` refuses it everywhere else, since it has no email.
 */
function serviceTokenOf(
  settings: ServiceTokenSettings,
  keys: JWTVerifyGetKey,
  headers: RequestHeaders,
  scope: ServiceTokenScope,
) {
  const expected = settings.scopes[scope];
  if (!expected) {
    return refused('not-set-up');
  }
  const token = headers[assertionHeader];
  if (token === undefined || token === '') {
    return refused('no-token');
  }
  return Effect.tryPromise({
    try: () =>
      jwtVerify(token, keys, {
        issuer: settings.teamDomain,
        audience: expected.audience,
        algorithms: ['RS256'],
        clockTolerance,
        requiredClaims: ['exp'],
      }),
    catch: (error) => error,
  }).pipe(
    Effect.matchEffect({
      onFailure: (error) =>
        Effect.logWarning(`The ${scope} service token did not verify.`, String(error)).pipe(
          Effect.andThen(refused(keysUnreadable(error) ? 'unavailable' : 'no-token')),
        ),
      onSuccess: ({ payload }) =>
        payload['common_name'] === expected.clientId &&
        (payload['email'] === undefined || payload['email'] === '')
          ? Effect.succeed(owner)
          : refused('refused'),
    }),
  );
}

/** The audience and the client ID of a scope, when both are set. */
function scopeOf(read: {
  readonly audience: Option.Option<string>;
  readonly clientId: Option.Option<string>;
}) {
  const audience = Option.getOrUndefined(read.audience);
  const clientId = Option.getOrUndefined(read.clientId);
  return audience && clientId ? { audience, clientId } : undefined;
}

/** The machine callers of production, each narrowed to its scope's application and token. */
export const ServiceTokensAccess = Layer.effect(ServiceTokens)(
  Config.all({
    teamDomain: Config.String('ACCESS_TEAM_DOMAIN'),
    tokens: serviceTokenSettings,
  }).pipe(
    Effect.map(({ teamDomain, tokens }) => {
      const team = teamOrigin(teamDomain);
      const agentStats = scopeOf(tokens['agent-stats']);
      const bankImport = scopeOf(tokens['bank-import']);
      const mcp = scopeOf(tokens.mcp);
      const settings: ServiceTokenSettings = {
        teamDomain: team,
        scopes: {
          ...(agentStats ? { 'agent-stats': agentStats } : {}),
          ...(bankImport ? { 'bank-import': bankImport } : {}),
          ...(mcp ? { mcp } : {}),
        },
      };
      const keys = sharedRemoteJWKSet(new URL('/cdn-cgi/access/certs', team));
      return {
        actorFor: (headers: RequestHeaders, scope: ServiceTokenScope) =>
          serviceTokenOf(settings, keys, headers, scope),
      };
    }),
  ),
);
