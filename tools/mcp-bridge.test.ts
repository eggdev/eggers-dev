import { expect, test } from 'bun:test';

import * as McpBridge from '@tools/mcp-bridge';

const sampleId = 'client-id-123.access';
const sampleSecret = 'super-secret-value-xyz';

async function* splitChunks(input: string) {
  yield input.slice(0, 20);
  yield `${input.slice(20)}\n`;
}

test('bridgeConfigOf validates required credentials and HTTPS URL rule without leaking secrets', () => {
  expect(() => McpBridge.bridgeConfigOf({})).toThrow('EGGERS_MCP_CLIENT_ID');
  expect(() =>
    McpBridge.bridgeConfigOf({ EGGERS_MCP_CLIENT_ID: sampleId, EGGERS_MCP_CLIENT_SECRET: '' }),
  ).toThrow('EGGERS_MCP_CLIENT_SECRET');
  expect(() =>
    McpBridge.bridgeConfigOf({
      EGGERS_MCP_CLIENT_ID: sampleId,
      EGGERS_MCP_CLIENT_SECRET: sampleSecret,
      EGGERS_MCP_URL: 'http://eggers.dev/studio/mcp',
    }),
  ).toThrow('https://');

  expect(
    McpBridge.bridgeConfigOf({
      EGGERS_MCP_CLIENT_ID: sampleId,
      EGGERS_MCP_CLIENT_SECRET: sampleSecret,
    }),
  ).toEqual({ url: McpBridge.defaultMcpUrl, clientId: sampleId, clientSecret: sampleSecret });

  expect(
    McpBridge.bridgeConfigOf({
      EGGERS_MCP_CLIENT_ID: sampleId,
      EGGERS_MCP_CLIENT_SECRET: sampleSecret,
      EGGERS_MCP_URL: 'http://localhost:8787/studio/mcp',
    }).url,
  ).toBe('http://localhost:8787/studio/mcp');

  expect(
    McpBridge.bridgeConfigOf({
      EGGERS_MCP_CLIENT_ID: sampleId,
      EGGERS_MCP_CLIENT_SECRET: sampleSecret,
      EGGERS_MCP_READONLY: '1',
    }),
  ).toEqual({
    url: McpBridge.defaultMcpUrl,
    clientId: sampleId,
    clientSecret: sampleSecret,
    readonly: true,
  });

  expect(() =>
    McpBridge.bridgeConfigOf({
      EGGERS_MCP_CLIENT_ID: sampleId,
      EGGERS_MCP_CLIENT_SECRET: sampleSecret,
      EGGERS_MCP_READONLY: 'typo-value',
    }),
  ).toThrow('EGGERS_MCP_READONLY');
});

test('EGGERS_MCP_READONLY=1 attaches X-Eggers-Mcp-Mode: readonly and surfaces 403 JSON-RPC errors', async () => {
  const modes: string[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const mode = request.headers.get('x-eggers-mcp-mode') ?? '';
      modes.push(mode);
      const payload = (await request.json()) as {
        id: number;
        method: string;
        params?: { name?: string };
      };
      if (mode === 'readonly' && payload.params?.name === 'update_profile') {
        return Response.json(
          {
            jsonrpc: '2.0',
            id: payload.id,
            error: { code: -32_003, message: '403 Forbidden: MCP session is read-only' },
            reason: '403 Forbidden: MCP session is read-only',
          },
          { status: 403 },
        );
      }
      return Response.json({ jsonrpc: '2.0', id: payload.id, result: { ok: true } });
    },
  });

  try {
    const config = McpBridge.bridgeConfigOf({
      EGGERS_MCP_CLIENT_ID: sampleId,
      EGGERS_MCP_CLIENT_SECRET: sampleSecret,
      EGGERS_MCP_URL: new URL('/studio/mcp', server.url).toString(),
      EGGERS_MCP_READONLY: '1',
    });
    const readOut = await McpBridge.forwardMcpLine(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'get_profile', arguments: {} },
      }),
      config,
      fetch,
    );
    const writeOut = await McpBridge.forwardMcpLine(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'update_profile', arguments: { name: 'Blocked' } },
      }),
      config,
      fetch,
    );
    expect(modes).toEqual(['readonly', 'readonly']);
    expect(JSON.parse(readOut ?? '')).toEqual({ jsonrpc: '2.0', id: 1, result: { ok: true } });
    expect(JSON.parse(writeOut ?? '')).toEqual({
      jsonrpc: '2.0',
      id: 2,
      error: { code: -32_003, message: '403 Forbidden: MCP session is read-only' },
    });
  } finally {
    server.stop(true);
  }
});

test('runStdioBridge forwards Access headers, suppresses 202 notifications, and sanitizes errors', async () => {
  const seenHeaders: Record<string, string>[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      seenHeaders.push({
        id: request.headers.get('cf-access-client-id') ?? '',
        secret: request.headers.get('cf-access-client-secret') ?? '',
      });
      const rawBody = await request.text();
      let payload: { id?: number; method?: string };
      try {
        payload = JSON.parse(rawBody) as { id?: number; method?: string };
      } catch {
        return Response.json(
          { jsonrpc: '2.0', id: null, error: { code: -32_700, message: 'Invalid JSON body.' } },
          { status: 400 },
        );
      }
      if (payload.method === 'notifications/initialized') {
        return new Response(null, { status: 202 });
      }
      if (payload.method === 'trigger/redirect') {
        return new Response('', {
          status: 302,
          headers: { location: 'https://login.example.test' },
        });
      }
      if (payload.method === 'trigger/echo-error') {
        return new Response(`forbidden ${sampleSecret}`, { status: 403 });
      }
      return Response.json({ jsonrpc: '2.0', id: payload.id, result: { ok: true } });
    },
  });

  try {
    const config = {
      url: new URL('/studio/mcp', server.url).toString(),
      clientId: sampleId,
      clientSecret: sampleSecret,
    };
    const input = [
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      '{bad',
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'trigger/redirect' }),
      JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'trigger/echo-error' }),
    ].join('\n');

    const stdout: string[] = [];
    const stderr: string[] = [];
    await McpBridge.runStdioBridge(
      splitChunks(input),
      { write: (chunk) => stdout.push(chunk) },
      { write: (chunk) => stderr.push(chunk) },
      config,
      fetch,
    );

    expect(seenHeaders.every((h) => h['id'] === sampleId && h['secret'] === sampleSecret)).toBe(
      true,
    );
    expect(stdout).toHaveLength(4);
    expect(JSON.parse(stdout[0] ?? '')).toEqual({ jsonrpc: '2.0', id: 1, result: { ok: true } });
    expect(JSON.parse(stdout[1] ?? '')).toEqual({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32_700, message: 'Invalid JSON body.' },
    });
    expect(JSON.parse(stdout[2] ?? '').error.message).toContain('HTTP 302');
    expect(stdout[3]).not.toContain(sampleSecret);
    expect(stdout[3]).toContain('[REDACTED]');
    expect(stderr).toHaveLength(0);

    const networkErr = await McpBridge.forwardMcpLine(
      JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }),
      config,
      () => Promise.reject(new Error(`boom ${sampleSecret}`)),
    );
    expect(networkErr).not.toContain(sampleSecret);
    expect(networkErr).toContain('[REDACTED]');
  } finally {
    server.stop(true);
  }
});
