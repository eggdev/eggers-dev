import { afterAll, expect, test } from 'bun:test';

import type { ServiceTokenScope } from '@repo/identity/service/service-tokens';
import { Effect } from 'effect';

import * as Access from '@/access';
import * as Mcp from '@/test/mcp';

const team = await Mcp.startAccessTeam();
afterAll(() => team.stop());

test('only the mcp token on its own application passes for scope mcp', async () => {
  const cases: [string, Promise<string> | string, ServiceTokenScope, unknown][] = [
    ['the mcp token', team.mcpToken(), 'mcp', Access.owner],
    [
      'wrong client on mcp audience',
      team.signed({ aud: Mcp.mcpAudience, commonName: Mcp.importClientId }),
      'mcp',
      'refused',
    ],
    [
      'owner human token on mcp audience',
      team.signed({ aud: Mcp.mcpAudience, email: Mcp.ownerEmail }),
      'mcp',
      'refused',
    ],
    [
      'bank-import token on mcp scope',
      team.signed({ aud: Mcp.importAudience, commonName: Mcp.importClientId }),
      'mcp',
      'no-token',
    ],
    ['mcp token on bank-import scope', team.mcpToken(), 'bank-import', 'no-token'],
    ['mcp token on agent-stats scope', team.mcpToken(), 'agent-stats', 'no-token'],
    ['empty header', '', 'mcp', 'no-token'],
  ];
  for (const [label, token, scope, expected] of cases) {
    const actual: unknown = await team.machineOf(Mcp.assertion(await token), scope);
    expect(actual, label).toEqual(expected);
  }
  expect(await team.machineOf(Mcp.assertion(await team.mcpToken()), 'mcp', false)).toBe(
    'not-set-up',
  );
});

test('until ACCESS_MCP_* secrets are set, POST /studio/mcp answers 503', async () => {
  const res = await Effect.runPromise(
    Effect.gen(function* () {
      const call = Mcp.mcpCaller(
        yield* Mcp.baseUrl,
        Mcp.assertion(yield* Effect.promise(team.mcpToken)),
      );
      return yield* call({ jsonrpc: '2.0', id: 1, method: 'ping' });
    }).pipe(Effect.provide(team.fullApi(false))),
  );
  expect(res).toEqual({
    status: 503,
    body: { reason: 'The API names no service token for MCP.' },
  });
});

test('credential narrowing blocks strangers, wrong scopes, and cross-route mcp token use', async () => {
  const results = await Effect.runPromise(
    Effect.gen(function* () {
      const base = yield* Mcp.baseUrl;
      const mcp = Mcp.assertion(yield* Effect.promise(team.mcpToken));
      const imp = Mcp.assertion(
        yield* Effect.promise(() =>
          team.signed({ aud: Mcp.importAudience, commonName: Mcp.importClientId }),
        ),
      );
      const stats = Mcp.assertion(
        yield* Effect.promise(() =>
          team.signed({ aud: Mcp.statsAudience, commonName: Mcp.statsClientId }),
        ),
      );
      const human = Mcp.assertion(
        yield* Effect.promise(() => team.signed({ aud: Mcp.mcpAudience, email: Mcp.ownerEmail })),
      );
      const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
      const post = (path: string, headers: globalThis.Record<string, string>, body: unknown) =>
        Effect.promise(() =>
          fetch(new URL(path, base), {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...headers },
            body: JSON.stringify(body),
          }).then((r) => r.status),
        );
      const get = (path: string, headers: globalThis.Record<string, string>) =>
        Effect.promise(() => fetch(new URL(path, base), { headers }).then((r) => r.status));
      return {
        stranger: yield* Mcp.mcpCaller(base, {})(ping),
        importOnMcp: yield* Mcp.mcpCaller(base, imp)(ping),
        statsOnMcp: yield* Mcp.mcpCaller(base, stats)(ping),
        humanOnMcp: yield* Mcp.mcpCaller(base, human)(ping),
        mcpOnImport: yield* post('/studio/bank-import', mcp, { text: '' }),
        mcpOnStats: yield* post('/studio/agent-stats', mcp, {}),
        mcpOnChatSpend: yield* get('/studio/chat/spend', mcp),
        mcpOnSync: yield* get('/sync', mcp),
      };
    }).pipe(Effect.provide(team.fullApi(true))),
  );
  expect(results.stranger.status).toBe(401);
  expect(results.importOnMcp.status).toBe(401);
  expect(results.statsOnMcp.status).toBe(401);
  expect(results.humanOnMcp.status).toBe(403);
  expect(results.mcpOnImport).toBe(401);
  expect(results.mcpOnStats).toBe(401);
  expect(results.mcpOnChatSpend).toBe(500);
  expect([401, 403, 500]).toContain(results.mcpOnSync);
});

test('MCP protocol handshake and error codes match JSON-RPC 2.0', async () => {
  const out = await Effect.runPromise(
    Effect.gen(function* () {
      const send = Mcp.mcpCaller(
        yield* Mcp.baseUrl,
        Mcp.assertion(yield* Effect.promise(team.mcpToken)),
      );
      return {
        init: yield* send({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't' } },
        }),
        notified: yield* send({ jsonrpc: '2.0', method: 'notifications/initialized' }),
        ping: yield* send({ jsonrpc: '2.0', id: 2, method: 'ping' }),
        list: yield* send({ jsonrpc: '2.0', id: 3, method: 'tools/list' }),
        badJson: yield* send('{not json'),
        badEnvelope: yield* send([{ jsonrpc: '2.0', id: 4, method: 'ping' }]),
        badMethod: yield* send({ jsonrpc: '2.0', id: 5, method: 'tools/nope' }),
        badTool: yield* send({
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: { name: 'does_not_exist', arguments: {} },
        }),
        notificationWithId: yield* send({
          jsonrpc: '2.0',
          id: 7,
          method: 'notifications/initialized',
        }),
      };
    }).pipe(Effect.provide(team.fullApi(true))),
  );
  expect(out.init.status).toBe(200);
  expect(out.init.body?.['result']).toMatchObject({ protocolVersion: '2025-03-26' });
  expect(out.notified).toEqual({ status: 202, body: null });
  expect(out.ping.body).toEqual({ jsonrpc: '2.0', id: 2, result: {} });
  const listResult = out.list.body?.['result'];
  const tools =
    listResult && typeof listResult === 'object' && 'tools' in listResult ? listResult.tools : [];
  const toolNames = globalThis.Array.isArray(tools)
    ? tools.map((tool) => (tool && typeof tool === 'object' && 'name' in tool ? tool.name : ''))
    : [];
  expect(toolNames).toContain('get_profile');
  expect(toolNames).toContain('import_bank_block');
  expect(toolNames).toContain('manage_job');
  expect(toolNames).toContain('generate_interview_prep');
  expect(out.badJson.status).toBe(400);
  expect(out.badJson.body?.['error']).toMatchObject({ code: -32_700 });
  expect(out.badEnvelope.status).toBe(400);
  expect(out.badEnvelope.body?.['error']).toMatchObject({ code: -32_600 });
  expect(out.badMethod.body?.['error']).toEqual({
    code: -32_601,
    message: 'Method not found: tools/nope',
  });
  expect(out.badTool.body?.['error']).toMatchObject({ code: -32_602 });
  expect(out.notificationWithId.status).toBe(200);
  expect(out.notificationWithId.body?.['error']).toMatchObject({ code: -32_601 });
});
