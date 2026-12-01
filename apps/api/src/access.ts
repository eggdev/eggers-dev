import { Actors } from '@repo/identity/service/actors';
import type { RequestHeaders } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import type { Actor } from '@repo/identity/types/actor';
import { SessionEnded, sessionEndedCode } from '@repo/sync/types/session-ended';
import { SessionExpired, sessionExpiredCode } from '@repo/sync/types/session-expired';
import { Config, Effect, Layer } from 'effect';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import type { JWTVerifyGetKey } from 'jose';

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
const ended = () => Effect.die(new SessionEnded({ code: sessionEndedCode }));

/** The owner's token is past its time: the client keeps its data and connects again, through Access. */
const expired = () => Effect.die(new SessionExpired({ code: sessionExpiredCode }));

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
        typeof payload.email === 'string' &&
        payload.email.toLowerCase() === settings.ownerEmail.toLowerCase()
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
      const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', settings.teamDomain));
      return { fromHeaders: (headers: RequestHeaders) => ownerOf(settings, keys, headers) };
    }),
  ),
);

/** The owner of a visitor's request in production: the one organization. */
export const OwnerAccess = Layer.succeed(Owner)({
  organizationOf: () => Effect.succeed(owner.organizationId),
});
