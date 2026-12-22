import { afterAll, beforeAll, expect, test } from 'bun:test';

import * as AgentStats from '@repo/bank/testing/agent-stats';
import { Actors } from '@repo/identity/service/actors';
import type { RequestHeaders } from '@repo/identity/service/actors';
import { ServiceTokens } from '@repo/identity/service/service-tokens';
import { ServiceTokenRefused } from '@repo/identity/types/service-token-refused';
import * as Protocol from '@repo/sync/types/protocol';
import * as SessionEnded2 from '@repo/sync/types/session-ended';
import * as SessionExpired2 from '@repo/sync/types/session-expired';
import { Cause, ConfigProvider, Deferred, Effect, Exit, Layer, Stream } from 'effect';
import { RpcClient } from 'effect/rpc';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { JWK } from 'jose';

import * as Access from '@/access';
import * as Socket from '@/test/socket';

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
  Access.ActorsAccess.pipe(
    Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: env() }))),
  );

/** What a failed check means to the sync server: an ended session, an expired sign-in, or a server fault. */
function outcomeOf(exit: Exit.Exit<unknown, unknown>) {
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  const failure = Cause.squash(exit.cause);
  if (failure instanceof SessionEnded2.SessionEnded) {
    return 'ended';
  }
  return failure instanceof SessionExpired2.SessionExpired ? 'expired' : 'fault';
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
  const cases: [string, Promise<string> | string, unknown][] = [
    ["the owner's token", token(), Access.owner],
    ['the email in another case', token({ email: 'AVERY@example.test' }), Access.owner],
    ['a clock 10 s late', token({ exp: now() - 10 }), Access.owner],
    ['a clock 10 s early', token({ nbf: now() + 10 }), Access.owner],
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
    Access.ownerOf({ teamDomain, audience, ownerEmail }, unreadableKeys, assertion(await token())),
  );
  expect(outcomeOf(exit)).toBe('fault');
});

/** The close code of a socket that sends `headers`, `open` when it stays open, or `refused`. */
function socketOutcome(url: string, headers: globalThis.Record<string, string>) {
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
      const url = yield* Socket.syncUrl;
      const outcome = (headers: globalThis.Record<string, string>) =>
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
          headers: { 'x-dev-organization-id': Access.owner.organizationId },
        }).then((response) => response.json()),
      );
      const theOwner = yield* outcome(assertion(yield* Effect.promise(() => token())));
      return { strangers, late, profile, theOwner };
    }).pipe(Effect.provide(Socket.testServerWith(Layer.orDie(actors())))),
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
      return calls === 1
        ? Effect.succeed(Access.owner)
        : Effect.die(new SessionExpired2.SessionExpired({ code: 4408 }));
    },
  });
}

test('a sign-in that expires on an open socket closes it with 4408, not 4401, so the client keeps its edits', async () => {
  const code = await Effect.runPromise(
    Effect.gen(function* () {
      const { client, code: closed } = yield* Socket.watchedSocketClient(yield* Socket.syncUrl);
      return yield* Effect.gen(function* () {
        const rpc = yield* RpcClient.make(Protocol.SyncRpcs);
        yield* rpc
          .Pull({ lastSyncId: 0, groups: [] })
          .pipe(Stream.runDrain, Effect.ignoreCause, Effect.forkScoped);
        return yield* Deferred.await(closed);
      }).pipe(Effect.scoped, Effect.provide(client));
    }).pipe(Effect.provide(Socket.testServerWith(ownerThenExpired()))),
  );
  expect(code).toBe(4408);
});

test('the team domain reads as a bare host, as Zero Trust shows it, or as a full URL', () => {
  expect(Access.teamOrigin('team.cloudflareaccess.com')).toBe('https://team.cloudflareaccess.com');
  expect(Access.teamOrigin(' team.cloudflareaccess.com/ ')).toBe(
    'https://team.cloudflareaccess.com',
  );
  expect(Access.teamOrigin('https://team.cloudflareaccess.com/')).toBe(
    'https://team.cloudflareaccess.com',
  );
  expect(Access.teamOrigin('http://127.0.0.1:4321')).toBe('http://127.0.0.1:4321');
  expect(() => Access.teamOrigin('')).toThrow();
});

/*
 * A Cloudflare Access service token: its Access token names the token's
 * client ID in `common_name` and carries no email. The collector's token has
 * its own Access application on `/studio/agent-stats`, with its own audience.
 */
const statsAudience = 'aud-agent-stats-test';
const statsClientId = 'c0ffee.access';

function serviceToken(
  claims: { commonName?: string; aud?: string; email?: string } = {},
  key = team.privateKey,
) {
  return new SignJWT({
    common_name: claims.commonName ?? statsClientId,
    ...(claims.email ? { email: claims.email } : {}),
    type: 'app',
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'team-key' })
    .setIssuer(teamDomain)
    .setAudience(claims.aud ?? statsAudience)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

/** The production machine callers, configured for the stand-in team, with the stats token set up or not. */
const serviceTokens = (setUp = true, domain = '') =>
  Access.ServiceTokensAccess.pipe(
    Layer.provide(
      ConfigProvider.layer(
        ConfigProvider.fromEnv({
          env: {
            ...env(),
            ...(domain ? { ACCESS_TEAM_DOMAIN: domain } : {}),
            ...(setUp
              ? {
                  ACCESS_AGENT_STATS_AUD: statsAudience,
                  ACCESS_AGENT_STATS_CLIENT_ID: statsClientId,
                }
              : {}),
          },
        }),
      ),
    ),
    Layer.orDie,
  );

/** What the machine callers answer for these headers: the actor, or the reason of the refusal. */
async function machineOf(headers: RequestHeaders, setUp = true, domain = '') {
  const exit = await Effect.runPromiseExit(
    Effect.gen(function* () {
      return yield* (yield* ServiceTokens).actorFor(headers, 'agent-stats');
    }).pipe(Effect.provide(serviceTokens(setUp, domain))),
  );
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  const failure = Cause.squash(exit.cause);
  return failure instanceof ServiceTokenRefused ? failure.reason : 'fault';
}

test('only the configured service token, on its own application, passes for agent stats', async () => {
  const cases: [string, Promise<string> | string, typeof Access.owner | string][] = [
    ['the stats token', serviceToken(), Access.owner],
    ['another service token', serviceToken({ commonName: 'other.access' }), 'refused'],
    ["the owner's own token on the stats application", token({ aud: statsAudience }), 'refused'],
    [
      'a token that names an email beside the client ID',
      serviceToken({ email: ownerEmail }),
      'refused',
    ],
    [
      'the stats token signed for the studio application',
      serviceToken({ aud: audience }),
      'no-token',
    ],
    ['the stats token signed by another key', serviceToken({}, stranger.privateKey), 'no-token'],
    ['no token at all', '', 'no-token'],
  ];
  for (const [name, value, expected] of cases) {
    expect(await machineOf(assertion(await value)), name).toEqual(expected);
  }
  expect(await machineOf(assertion(await serviceToken()), false)).toBe('not-set-up');
});

test('every other route refuses a service token: it is never the owner', async () => {
  // The token carries no email, so the owner's check ends the session on the
  // studio's application, and faults on any other.
  expect(await actorOf(assertion(await serviceToken({ aud: audience })))).toBe('ended');
  expect(await actorOf(assertion(await serviceToken()))).toBe('fault');
});

test('on the whole API, the stats token uploads agent stats and reaches no other studio route', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const base = (yield* Socket.syncUrl).replace('ws', 'http').replace(/\/sync$/u, '');
      const call = (path: string, init: RequestInit) =>
        Effect.promise(() =>
          fetch(new URL(path, base), init).then(async (response) => ({
            status: response.status,
            body: await response.text(),
          })),
        );
      const machine = assertion(yield* Effect.promise(() => serviceToken()));
      const person = assertion(yield* Effect.promise(() => token({ aud: statsAudience })));
      const studio = assertion(yield* Effect.promise(() => token()));
      const body = JSON.stringify(AgentStats.statsDocument(new Date().toISOString()));
      const upload = (headers: globalThis.Record<string, string>) =>
        call('/studio/agent-stats', { method: 'POST', headers, body });
      const asOwner = yield* upload(person);
      const asStudio = yield* upload(studio);
      const asStranger = yield* upload({});
      const asMachine = yield* upload(machine);
      const again = yield* upload(machine);
      const spend = yield* call('/studio/chat/spend', { headers: machine });
      const openings = yield* call('/studio/boards/openings?url=x', { headers: machine });
      const mine = yield* call('/studio/bank-mine', {
        method: 'POST',
        headers: machine,
        body: JSON.stringify({ repo: 'eggdev/eggers-dev' }),
      });
      const socket = yield* Effect.promise(() =>
        socketOutcome(`${base.replace('http', 'ws')}/sync`, machine),
      );
      const bank = yield* call('/public/bank', {
        headers: { 'x-dev-organization-id': Access.owner.organizationId },
      });
      return {
        asOwner,
        asStudio,
        asStranger,
        asMachine,
        again,
        spend,
        openings,
        mine,
        socket,
        bank,
      };
    }).pipe(
      Effect.provide(
        Socket.testServerWith(Layer.orDie(actors()), undefined, undefined, serviceTokens()),
      ),
    ),
  );
  // The owner signs in for the studio, not for the collector's token.
  expect(result.asOwner.status).toBe(403);
  expect(result.asStudio.status).toBe(401);
  expect(result.asStranger.status).toBe(401);
  expect(result.asMachine.status).toBe(200);
  expect(result.again.status).toBe(200);
  expect(result.spend.status).not.toBe(200);
  expect(result.openings.status).not.toBe(200);
  expect(result.mine.status).not.toBe(200);
  expect(result.socket).toBe('refused');
  expect(result.bank.body).toContain('Using Claude Code since August 2025');
});

test('keys of the team that cannot be read answer as unavailable, not as a wrong token', async () => {
  // A team whose certs address does not answer: nothing listens on port 9.
  const down = 'http://127.0.0.1:9';
  const signed = await new SignJWT({ common_name: statsClientId, type: 'app' })
    .setProtectedHeader({ alg: 'RS256', kid: 'team-key' })
    .setIssuer(down)
    .setAudience(statsAudience)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(team.privateKey);
  expect(await machineOf(assertion(signed), true, down)).toBe('unavailable');
});
