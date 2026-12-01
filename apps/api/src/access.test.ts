import { afterAll, beforeAll, expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import type { RequestHeaders } from '@repo/identity/service/actors';
import { SyncRpcs } from '@repo/sync/types/protocol';
import { SessionEnded } from '@repo/sync/types/session-ended';
import { SessionExpired } from '@repo/sync/types/session-expired';
import { Cause, ConfigProvider, Deferred, Effect, Exit, Layer, Stream } from 'effect';
import { RpcClient } from 'effect/rpc';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { JWK } from 'jose';

import { ActorsAccess, owner, ownerOf, teamOrigin } from '@/access';
import { syncUrl, testServerWith, watchedSocketClient } from '@/test/socket';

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

/** Seconds since the epoch, now. */
const now = () => Math.floor(Date.now() / 1000);

/** An Access token, as Access signs it for the studio application, with each claim open to change. */
function token(
  claims: { email?: string; aud?: string; iss?: string; exp?: number | null; nbf?: number } = {},
  key = team.privateKey,
) {
  const jwt = new SignJWT({ email: claims.email ?? ownerEmail })
    .setProtectedHeader({ alg: 'RS256', kid: 'team-key' })
    .setIssuer(claims.iss ?? teamDomain)
    .setAudience(claims.aud ?? audience)
    .setIssuedAt();
  if (claims.nbf !== undefined) {
    jwt.setNotBefore(claims.nbf);
  }
  if (claims.exp !== null) {
    jwt.setExpirationTime(claims.exp ?? '5m');
  }
  return jwt.sign(key);
}

/** The settings of the stand-in team. The team domain has a trailing slash, as a copy from a browser may. */
const env = () => ({
  ACCESS_TEAM_DOMAIN: `${teamDomain}/`,
  ACCESS_AUD: audience,
  ACCESS_OWNER_EMAIL: ownerEmail,
});

/** The production actors, configured for the stand-in team. */
const actors = () =>
  ActorsAccess.pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: env() }))));

/** What a failed check means to the sync server: an ended session, an expired sign-in, or a server fault. */
function outcomeOf(exit: Exit.Exit<unknown, unknown>) {
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  const failure = Cause.squash(exit.cause);
  if (failure instanceof SessionEnded) {
    return 'ended';
  }
  return failure instanceof SessionExpired ? 'expired' : 'fault';
}

/** The actor that the production Layer finds for these headers, or what its failure means. */
async function actorOf(headers: RequestHeaders) {
  return outcomeOf(
    await Effect.runPromiseExit(
      Effect.gen(function* () {
        return yield* (yield* Actors).fromHeaders(headers);
      }).pipe(Effect.provide(actors())),
    ),
  );
}

const assertion = (value: string) => ({ 'cf-access-jwt-assertion': value });

test('each Access token reads as the owner, an ended session, an expired sign-in or a server fault', async () => {
  const cases: Array<[string, Promise<string> | string, unknown]> = [
    ["the owner's token", token(), owner],
    ['the email in another case', token({ email: 'AVERY@example.test' }), owner],
    ['a clock 10 s late', token({ exp: now() - 10 }), owner],
    ['a clock 10 s early', token({ nbf: now() + 10 }), owner],
    ['a verified token of another person', token({ email: 'x@example.test' }), 'ended'],
    ["the owner's token 2 minutes past its time", token({ exp: now() - 120 }), 'expired'],
    ['a token 2 minutes early', token({ nbf: now() + 120 }), 'fault'],
    ['another key', token({}, stranger.privateKey), 'fault'],
    ['another audience', token({ aud: 'another-application' }), 'fault'],
    ['another team', token({ iss: 'https://other.cloudflareaccess.com' }), 'fault'],
    ['no time', token({ exp: null }), 'fault'],
    ['no token at all', 'not-a-token', 'fault'],
    ['an empty header', '', 'fault'],
  ];
  for (const [name, value, expected] of cases) {
    expect(await actorOf(assertion(await value)), name).toEqual(expected);
  }
});

/** Team keys that cannot be read, as when the certs address does not answer. */
const unreadableKeys = () => Promise.reject(new Error('The certs address did not answer.'));

test('keys of the team that cannot be read are a server fault, so no client deletes its data', async () => {
  const exit = await Effect.runPromiseExit(
    ownerOf({ teamDomain, audience, ownerEmail }, unreadableKeys, assertion(await token())),
  );
  expect(outcomeOf(exit)).toBe('fault');
});

/** The close code of a socket that sends `headers`, `open` when it stays open, or `refused`. */
function socketOutcome(url: string, headers: Record<string, string>) {
  return new Promise<number | 'open' | 'refused'>((resolve) => {
    const socket = new WebSocket(url, { headers });
    let opened = false;
    socket.addEventListener('close', (event) => resolve(opened ? event.code : 'refused'));
    socket.addEventListener('open', () => {
      opened = true;
      setTimeout(() => {
        resolve('open');
        socket.close();
      }, 300);
    });
  });
}

test('on the whole API, a stranger never gets a socket, the profile stays empty, and the owner gets in', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const url = yield* syncUrl;
      const outcome = (headers: Record<string, string>) =>
        Effect.promise(() => socketOutcome(url, headers));
      const strangers = [
        yield* outcome({}),
        yield* outcome({ 'x-dev-user-id': 'owner', 'x-dev-organization-id': 'owner' }),
        yield* outcome(assertion(yield* Effect.promise(() => token({ email: 'x@example.test' })))),
      ];
      const late = yield* outcome(
        assertion(yield* Effect.promise(() => token({ exp: now() - 120 }))),
      );
      const profile = yield* Effect.promise(() =>
        fetch(new URL('/public/profile', url.replace('ws', 'http')), {
          headers: { 'x-dev-organization-id': owner.organizationId },
        }).then((response) => response.json()),
      );
      const theOwner = yield* outcome(assertion(yield* Effect.promise(() => token())));
      return { strangers, late, profile, theOwner };
    }).pipe(Effect.provide(testServerWith(Layer.orDie(actors())))),
  );
  expect(result.strangers).toEqual(['refused', 'refused', 4401]);
  expect(result.late).toBe(4408);
  expect(result.profile).toEqual({ profile: null });
  expect(result.theOwner).toBe('open');
});

/** Actors that find the owner at the upgrade of the socket, and an expired sign-in at each call after it. */
function ownerThenExpired() {
  let calls = 0;
  return Layer.succeed(Actors)({
    fromHeaders: () => {
      calls += 1;
      return calls === 1 ? Effect.succeed(owner) : Effect.die(new SessionExpired({ code: 4408 }));
    },
  });
}

test('a sign-in that expires on an open socket closes it with 4408, not 4401, so the client keeps its edits', async () => {
  const code = await Effect.runPromise(
    Effect.gen(function* () {
      const { client, code: closed } = yield* watchedSocketClient(yield* syncUrl);
      return yield* Effect.gen(function* () {
        const rpc = yield* RpcClient.make(SyncRpcs);
        yield* rpc
          .Pull({ lastSyncId: 0, groups: [] })
          .pipe(Stream.runDrain, Effect.ignoreCause, Effect.forkScoped);
        return yield* Deferred.await(closed);
      }).pipe(Effect.scoped, Effect.provide(client));
    }).pipe(Effect.provide(testServerWith(ownerThenExpired()))),
  );
  expect(code).toBe(4408);
});

test('the team domain reads as a bare host, as Zero Trust shows it, or as a full URL', () => {
  expect(teamOrigin('team.cloudflareaccess.com')).toBe('https://team.cloudflareaccess.com');
  expect(teamOrigin(' team.cloudflareaccess.com/ ')).toBe('https://team.cloudflareaccess.com');
  expect(teamOrigin('https://team.cloudflareaccess.com/')).toBe(
    'https://team.cloudflareaccess.com',
  );
  expect(teamOrigin('http://127.0.0.1:4321')).toBe('http://127.0.0.1:4321');
  expect(() => teamOrigin('')).toThrow();
});
