import { afterAll, beforeAll, expect, test } from 'bun:test';

import * as Import from '@repo/bank/testing/import';
import type { RequestHeaders } from '@repo/identity/service/actors';
import { ServiceTokens } from '@repo/identity/service/service-tokens';
import type { ServiceTokenScope } from '@repo/identity/service/service-tokens';
import { ServiceTokenRefused } from '@repo/identity/types/service-token-refused';
import { Cause, ConfigProvider, Effect, Exit, Layer } from 'effect';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { JWK } from 'jose';

import * as Access from '@/access';
import * as Socket from '@/test/socket';

/*
 * The service token of the machine import, against a stand-in for
 * Cloudflare Access: a team with its own signing key, whose certs address
 * serves the public half. Every person and token is invented.
 */
const team = await generateKeyPair('RS256');
const ownerEmail = 'avery@example.test';
const studioAudience = 'aud-studio-test';
const importAudience = 'aud-bank-import-test';
const importClientId = 'b4nk.access';
const statsAudience = 'aud-agent-stats-test';
const statsClientId = 'c0ffee.access';
let certs: ReturnType<typeof Bun.serve>;
let teamDomain = '';

beforeAll(async () => {
  const jwk: JWK = {
    ...(await exportJWK(team.publicKey)),
    kid: 'team-key',
    alg: 'RS256',
  };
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

/** An Access token of the team: a service token's by default, or a person's with `email`. */
function signed(claims: { aud: string; commonName?: string; email?: string }) {
  return new SignJWT({
    ...(claims.commonName ? { common_name: claims.commonName, type: 'app' } : {}),
    ...(claims.email ? { email: claims.email } : {}),
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'team-key' })
    .setIssuer(teamDomain)
    .setAudience(claims.aud)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(team.privateKey);
}

const importToken = () => signed({ aud: importAudience, commonName: importClientId });
const assertion = (value: string) => ({ 'cf-access-jwt-assertion': value });

/** The settings of the stand-in team, with both machine scopes set up or none. */
const config = (setUp: boolean) =>
  ConfigProvider.layer(
    ConfigProvider.fromEnv({
      env: {
        ACCESS_TEAM_DOMAIN: teamDomain,
        ACCESS_AUD: studioAudience,
        ACCESS_OWNER_EMAIL: ownerEmail,
        ...(setUp
          ? {
              ACCESS_BANK_IMPORT_AUD: importAudience,
              ACCESS_BANK_IMPORT_CLIENT_ID: importClientId,
              ACCESS_AGENT_STATS_AUD: statsAudience,
              ACCESS_AGENT_STATS_CLIENT_ID: statsClientId,
            }
          : {}),
      },
    }),
  );

const serviceTokens = (setUp = true) =>
  Access.ServiceTokensAccess.pipe(Layer.provide(config(setUp)), Layer.orDie);

/** What the machine callers answer for these headers and this scope: the actor, or the reason. */
async function machineOf(headers: RequestHeaders, scope: ServiceTokenScope, setUp = true) {
  const exit = await Effect.runPromiseExit(
    Effect.gen(function* () {
      return yield* (yield* ServiceTokens).actorFor(headers, scope);
    }).pipe(Effect.provide(serviceTokens(setUp))),
  );
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  const failure = Cause.squash(exit.cause);
  return failure instanceof ServiceTokenRefused ? failure.reason : 'fault';
}

test('only the import token, on its own application, passes for the bank import', async () => {
  const cases: [string, Promise<string> | string, ServiceTokenScope, unknown][] = [
    ['the import token', importToken(), 'bank-import', Access.owner],
    [
      'another token on the import application',
      signed({ aud: importAudience, commonName: statsClientId }),
      'bank-import',
      'refused',
    ],
    [
      "the owner's own token on the import application",
      signed({ aud: importAudience, email: ownerEmail }),
      'bank-import',
      'refused',
    ],
    [
      'the stats token',
      signed({ aud: statsAudience, commonName: statsClientId }),
      'bank-import',
      'no-token',
    ],
    ['the import token for agent stats', importToken(), 'agent-stats', 'no-token'],
    ['no token at all', '', 'bank-import', 'no-token'],
  ];
  for (const [name, value, scope, expected] of cases) {
    const actual: unknown = await machineOf(assertion(await value), scope);
    expect(actual, name).toEqual(expected);
  }
  expect(await machineOf(assertion(await importToken()), 'bank-import', false)).toBe('not-set-up');
});

type Answer = {
  readonly status: number;
  readonly body: globalThis.Record<string, unknown>;
};

/** Calls the import route of a whole API with these headers, and gives the status and the JSON. */
function callerOf(base: string) {
  return (headers: globalThis.Record<string, string>, body: unknown) =>
    Effect.promise(() =>
      fetch(new URL('/studio/bank-import', base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }).then(async (response): Promise<Answer> => ({
        status: response.status,
        body: (await response.json()) as globalThis.Record<string, unknown>,
      })),
    );
}

const baseUrl = Socket.syncUrl.pipe(
  Effect.map((url) => url.replace('ws', 'http').replace(/\/sync$/u, '')),
);

const fullApi = (setUp: boolean) =>
  Socket.testServerWith(
    Layer.orDie(Access.ActorsAccess.pipe(Layer.provide(config(setUp)))),
    undefined,
    undefined,
    serviceTokens(setUp),
  );

/** Whether each item of an answer was added, or would be. */
const added = (answer: Answer) =>
  (answer.body['items'] as ReadonlyArray<globalThis.Record<string, unknown>>).map(
    (item) => item['added'] ?? item['wouldAdd'],
  );

test('on the whole API, the import token imports a block once, and every other caller is refused', async () => {
  const text = `\`\`\`bank-import\n${JSON.stringify(Import.minedBlock)}\n\`\`\``;
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const call = callerOf(yield* baseUrl);
      const machine = assertion(yield* Effect.promise(importToken));
      const stats = assertion(
        yield* Effect.promise(() => signed({ aud: statsAudience, commonName: statsClientId })),
      );
      const person = assertion(
        yield* Effect.promise(() => signed({ aud: importAudience, email: ownerEmail })),
      );
      return {
        stranger: yield* call({}, { text }),
        stats: yield* call(stats, { text }),
        person: yield* call(person, { text }),
        notJson: yield* call(machine, 'text'),
        noText: yield* call(machine, { roleId: 'r1' }),
        dryRun: yield* call(machine, { text, dryRun: true }),
        first: yield* call(machine, { text }),
        second: yield* call(machine, { text }),
        unknownRole: yield* call(machine, { text, roleId: 'r-gone' }),
        roles: yield* call(machine, { text: '', dryRun: true }),
      };
    }).pipe(Effect.provide(fullApi(true))),
  );
  expect(result.stranger.status).toBe(401);
  expect(result.stats.status).toBe(401);
  expect(result.person).toEqual({
    status: 403,
    body: { reason: 'This token may not import into the bank.' },
  });
  expect(result.notJson.status).toBe(400);
  expect(result.noText.status).toBe(400);
  expect(result.dryRun.status).toBe(200);
  expect(added(result.dryRun)).toEqual([true, true, true, false, true, true, true, true]);
  expect(result.first.status).toBe(200);
  expect(added(result.first)).toEqual([true, true, true, false, true, true, true, true]);
  expect(result.second.status).toBe(200);
  expect(added(result.second).every((item) => item === false)).toBe(true);
  expect(result.unknownRole.status).toBe(404);
  expect(result.unknownRole.body['reason']).toBe('No role in the bank has the ID "r-gone".');
  expect(result.roles.body).toMatchObject({
    problem: 'Paste a bank-import block first.',
    roles: [{ employer: 'Quillby', start: '2019-04', end: '2022-08', kind: 'job' }],
  });
});

test('until its secrets are set, the import route answers 503', async () => {
  const answer = await Effect.runPromise(
    Effect.gen(function* () {
      const call = callerOf(yield* baseUrl);
      return yield* call(assertion(yield* Effect.promise(importToken)), {
        text: '',
      });
    }).pipe(Effect.provide(fullApi(false))),
  );
  expect(answer).toEqual({
    status: 503,
    body: { reason: 'The API names no service token for the bank import.' },
  });
});
