import { afterAll, beforeAll, expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import type { RequestHeaders } from '@repo/identity/service/actors';
import { SessionEnded } from '@repo/sync/types/session-ended';
import { Cause, ConfigProvider, Effect, Exit, Layer } from 'effect';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { JWK } from 'jose';

import { ActorsAccess, owner, ownerOf } from '@/access';
import { syncUrl, testServerWith } from '@/test/socket';

/*
 * A stand-in for Cloudflare Access: a team with its own signing key, whose
 * certs address serves the public half, as Access does at
 * `/cdn-cgi/access/certs`. Every person and token is invented.
 */
const team = await generateKeyPair('RS256');
const stranger = await generateKeyPair('RS256');
const ownerEmail = 'avery@example.test';
const audience = 'aud-studio-test';
let certs: ReturnType<typeof Bun.serve>;
let teamDomain = '';

beforeAll(async () => {
  const jwk: JWK = { ...(await exportJWK(team.publicKey)), kid: 'team-key', alg: 'RS256' };
  certs = Bun.serve({
    port: 0,
    fetch: (request) =>
      new URL(request.url).pathname === '/cdn-cgi/access/certs'
        ? Response.json({ keys: [jwk] })
        : new Response('not found', { status: 404 }),
  });
  teamDomain = certs.url.origin;
});
afterAll(() => certs.stop(true));

/** An Access token, as Access signs it for the studio application, with each claim open to change. */
function token(
  claims: { email?: string; aud?: string; iss?: string; exp?: number } = {},
  key = team.privateKey,
) {
  return new SignJWT({ email: claims.email ?? ownerEmail })
    .setProtectedHeader({ alg: 'RS256', kid: 'team-key' })
    .setIssuer(claims.iss ?? teamDomain)
    .setAudience(claims.aud ?? audience)
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? '5m')
    .sign(key);
}

const env = () => ({
  ACCESS_TEAM_DOMAIN: teamDomain,
  ACCESS_AUD: audience,
  ACCESS_OWNER_EMAIL: ownerEmail,
});

/** The production actors, configured for the stand-in team. */
const actors = () =>
  ActorsAccess.pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: env() }))));

/** The actor that the production Layer finds for these headers, or `ended` when the request has no session. */
function actorOf(headers: RequestHeaders) {
  return Effect.runPromiseExit(
    Effect.gen(function* () {
      return yield* (yield* Actors).fromHeaders(headers);
    }).pipe(Effect.provide(actors())),
  ).then((exit) => {
    if (Exit.isSuccess(exit)) {
      return exit.value;
    }
    return Cause.squash(exit.cause) instanceof SessionEnded ? 'ended' : exit;
  });
}

const assertion = (value: string) => ({ 'cf-access-jwt-assertion': value });

test("the owner's Access token is the owner", async () => {
  expect(await actorOf(assertion(await token()))).toEqual(owner);
  expect(await actorOf(assertion(await token({ email: 'AVERY@example.test' })))).toEqual(owner);
});

test('a request with no Access token has no session, whatever development headers it sends', async () => {
  expect(await actorOf({})).toBe('ended');
  expect(await actorOf({ 'x-dev-user-id': 'owner', 'x-dev-organization-id': 'owner' })).toBe(
    'ended',
  );
  expect(await actorOf({ cookie: 'dev-organization-id=owner' })).toBe('ended');
  expect(await actorOf(assertion(''))).toBe('ended');
});

test('a token for another person, audience or team, or one past its time, has no session', async () => {
  expect(await actorOf(assertion(await token({ email: 'stranger@example.test' })))).toBe('ended');
  expect(await actorOf(assertion(await token({ aud: 'another-application' })))).toBe('ended');
  expect(await actorOf(assertion(await token({ iss: 'https://other.cloudflareaccess.com' })))).toBe(
    'ended',
  );
  const past = Math.floor(Date.now() / 1000) - 60;
  expect(await actorOf(assertion(await token({ exp: past })))).toBe('ended');
});

test('a token that the team did not sign, or that is not a token, has no session', async () => {
  expect(await actorOf(assertion(await token({}, stranger.privateKey)))).toBe('ended');
  expect(await actorOf(assertion('not-a-token'))).toBe('ended');
});

/** Team keys that cannot be read, as when the certs address does not answer. */
const unreadableKeys = () => Promise.reject(new Error('The certs address did not answer.'));

test('a token whose certs cannot be read has no session', async () => {
  const exit = await Effect.runPromiseExit(
    ownerOf({ teamDomain, audience, ownerEmail }, unreadableKeys, assertion(await token())),
  );
  expect(Exit.isFailure(exit) && Cause.squash(exit.cause) instanceof SessionEnded).toBe(true);
});

/**
 * The close code of a socket to `url` that sends `headers`, or `open` when it
 * is still open a moment after it opened. A refused socket opens and closes
 * at once with code 4401.
 */
function socketOutcome(url: string, headers: Record<string, string>) {
  return new Promise<number | 'open'>((resolve) => {
    const socket = new WebSocket(url, { headers });
    socket.addEventListener('close', (event) => resolve(event.code));
    socket.addEventListener('open', () => {
      setTimeout(() => {
        resolve('open');
        socket.close();
      }, 300);
    });
  });
}

test('on the whole API, a stranger is refused at the sync socket and the profile stays empty, and the owner gets in', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const url = yield* syncUrl;
      const strangers = [
        yield* Effect.promise(() => socketOutcome(url, {})),
        yield* Effect.promise(() =>
          socketOutcome(url, { 'x-dev-user-id': 'owner', 'x-dev-organization-id': 'owner' }),
        ),
        yield* Effect.promise(async () =>
          socketOutcome(url, assertion(await token({ email: 'stranger@example.test' }))),
        ),
      ];
      const profile = yield* Effect.promise(() =>
        fetch(new URL('/public/profile', url.replace('ws', 'http')), {
          headers: { 'x-dev-organization-id': owner.organizationId },
        }).then((response) => response.json()),
      );
      const theOwner = yield* Effect.promise(async () =>
        socketOutcome(url, assertion(await token())),
      );
      return { strangers, profile, theOwner };
    }).pipe(Effect.provide(testServerWith(Layer.orDie(actors())))),
  );
  expect(result.strangers).toEqual([4401, 4401, 4401]);
  expect(result.profile).toEqual({ profile: null });
  expect(result.theOwner).toBe('open');
});
