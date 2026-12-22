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
 * Stand-in Cloudflare Access team with RS256 keys for testing POST /studio/mcp.
 * Every person, company, and token is invented.
 */
export const ownerEmail = 'morgan@example.test';
const studioAudience = 'aud-studio-test';
export const mcpAudience = 'aud-mcp-test';
const mcpClientId = 'mcp-client.access';
export const importAudience = 'aud-bank-import-test';
export const importClientId = 'import-client.access';
export const statsAudience = 'aud-agent-stats-test';
export const statsClientId = 'stats-client.access';

function toRecord(value: unknown): globalThis.Record<string, unknown> {
  return value && typeof value === 'object' && !globalThis.Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

export async function startAccessTeam() {
  const team = await generateKeyPair('RS256');
  const jwk: JWK = { ...(await exportJWK(team.publicKey)), kid: 'mcp-team-key', alg: 'RS256' };
  const certs = Bun.serve({
    port: 0,
    fetch: (request) =>
      new URL(request.url).pathname === '/cdn-cgi/access/certs'
        ? Response.json({ keys: [jwk] })
        : new Response('not found', { status: 404 }),
  });
  const teamDomain = certs.url.origin;
  const signed = (claims: { aud: string; commonName?: string; email?: string }) =>
    new SignJWT({
      ...(claims.commonName ? { common_name: claims.commonName, type: 'app' } : {}),
      ...(claims.email ? { email: claims.email } : {}),
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'mcp-team-key' })
      .setIssuer(teamDomain)
      .setAudience(claims.aud)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(team.privateKey);
  const config = (setUp: boolean) =>
    ConfigProvider.layer(
      ConfigProvider.fromEnv({
        env: {
          ACCESS_TEAM_DOMAIN: teamDomain,
          ACCESS_AUD: studioAudience,
          ACCESS_OWNER_EMAIL: ownerEmail,
          ...(setUp
            ? {
                ACCESS_MCP_AUD: mcpAudience,
                ACCESS_MCP_CLIENT_ID: mcpClientId,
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
  const fullApi = (setUp: boolean) =>
    Socket.testServerWith(
      Layer.orDie(Access.ActorsAccess.pipe(Layer.provide(config(setUp)))),
      undefined,
      undefined,
      serviceTokens(setUp),
    );
  const machineOf = async (headers: RequestHeaders, scope: ServiceTokenScope, setUp = true) => {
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
  };
  return {
    stop: () => certs.stop(true),
    signed,
    mcpToken: () => signed({ aud: mcpAudience, commonName: mcpClientId }),
    fullApi,
    machineOf,
  };
}

export const assertion = (value: string) => ({ 'cf-access-jwt-assertion': value });

export const baseUrl = Socket.syncUrl.pipe(
  Effect.map((url) => url.replace('ws', 'http').replace(/\/sync$/u, '')),
);

export type RpcResponse = {
  readonly status: number;
  readonly body: globalThis.Record<string, unknown> | null;
};

export function mcpCaller(base: string, headers: globalThis.Record<string, string>) {
  return (payload: unknown) =>
    Effect.promise(async (): Promise<RpcResponse> => {
      const response = await fetch(new URL('/studio/mcp', base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: typeof payload === 'string' ? payload : JSON.stringify(payload),
      });
      const text = await response.text();
      return {
        status: response.status,
        body: text ? toRecord(JSON.parse(text)) : null,
      };
    });
}

export function callTool(
  send: (payload: unknown) => Effect.Effect<RpcResponse>,
  id: number,
  name: string,
  args: globalThis.Record<string, unknown> = {},
) {
  return send({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  }).pipe(
    Effect.map((res) => {
      const result = toRecord(res.body?.['result']);
      return {
        status: res.status,
        isError: result['isError'] === true,
        data: toRecord(result['structuredContent']),
      };
    }),
  );
}
