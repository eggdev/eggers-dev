/**
 * Local stdio bridge for the remote Eggers.dev Studio MCP endpoint.
 *
 * Reads newline-delimited JSON-RPC 2.0 messages from stdin, forwards each to
 * `EGGERS_MCP_URL` (default `https://eggers.dev/studio/mcp`) with Cloudflare
 * Access service-token headers (`CF-Access-Client-Id` /
 * `CF-Access-Client-Secret`), and writes responses to stdout. Never prints
 * credential values.
 */

export const defaultMcpUrl = 'https://eggers.dev/studio/mcp';

export type McpBridgeConfig = {
  readonly url: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly readonly?: boolean;
};

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

type WritableLike = {
  readonly write: (chunk: string) => unknown;
};

function isLocalHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

function parseReadonlyEnv(raw: string | undefined): boolean {
  const normalized = raw?.trim().toLowerCase() ?? '';
  if (normalized === '' || normalized === '0' || normalized === 'false') {
    return false;
  }
  if (normalized === '1' || normalized === 'true' || normalized === 'readonly') {
    return true;
  }
  throw new Error('Invalid EGGERS_MCP_READONLY: expected 1, true, readonly, 0, or false.');
}

/** Validates bridge configuration from environment variables without echoing secret values. */
export function bridgeConfigOf(env: Readonly<Record<string, string | undefined>>): McpBridgeConfig {
  const clientId = env['EGGERS_MCP_CLIENT_ID']?.trim() ?? '';
  const clientSecret = env['EGGERS_MCP_CLIENT_SECRET']?.trim() ?? '';
  if (!clientId || !clientSecret) {
    throw new Error(
      'Set EGGERS_MCP_CLIENT_ID and EGGERS_MCP_CLIENT_SECRET (for example via op-env-run eggers-mcp -- ...).',
    );
  }
  const rawUrl = env['EGGERS_MCP_URL']?.trim() || defaultMcpUrl;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid EGGERS_MCP_URL: ${rawUrl}`);
  }
  if (
    parsed.protocol !== 'https:' &&
    !(parsed.protocol === 'http:' && isLocalHostname(parsed.hostname))
  ) {
    throw new Error('EGGERS_MCP_URL must use https:// (except localhost, 127.0.0.1, or [::1]).');
  }
  const readonly = parseReadonlyEnv(env['EGGERS_MCP_READONLY']);
  return {
    url: parsed.toString(),
    clientId,
    clientSecret,
    ...(readonly ? { readonly: true } : {}),
  };
}

function extractRequestId(line: string): {
  readonly hasId: boolean;
  readonly id: string | number | null;
} {
  try {
    const parsed: unknown = JSON.parse(line);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      Object.hasOwn(parsed, 'id')
    ) {
      const raw = Reflect.get(parsed, 'id');
      if (raw === null || typeof raw === 'string' || typeof raw === 'number') {
        return { hasId: true, id: raw };
      }
    }
  } catch {
    // Let the remote server return the canonical parse error for malformed JSON.
  }
  return { hasId: false, id: null };
}

function rpcErrorLine(id: string | number | null, message: string): string {
  return JSON.stringify({
    jsonrpc: '2.0',
    id,
    error: { code: -32_000, message },
  });
}

function sanitizeMessage(text: string, config: McpBridgeConfig): string {
  return text
    .replaceAll(config.clientSecret, '[REDACTED]')
    .replaceAll(config.clientId, '[REDACTED]');
}

function parseJsonRpcError(body: string): string | null {
  if (body === '') {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(body);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      Reflect.get(parsed, 'jsonrpc') === '2.0' &&
      Object.hasOwn(parsed, 'error')
    ) {
      return JSON.stringify({
        jsonrpc: '2.0',
        id: Object.hasOwn(parsed, 'id') ? Reflect.get(parsed, 'id') : null,
        error: Reflect.get(parsed, 'error'),
      });
    }
  } catch {
    // Only JSON protocol frames can cross the bridge.
    return null;
  }
  return null;
}

function reportBridgeFailure(
  hasId: boolean,
  id: string | number | null,
  message: string,
  stderr: WritableLike,
): string | null {
  if (hasId) {
    return rpcErrorLine(id, message);
  }
  stderr.write(`mcp-bridge: ${message}\n`);
  return null;
}

function handleErrorStatus(
  status: number,
  body: string,
  hasId: boolean,
  id: string | number | null,
  config: McpBridgeConfig,
  stderr: WritableLike,
): string | null {
  if (status === 400 || status === 403) {
    const rpcError = parseJsonRpcError(body);
    if (rpcError !== null) {
      return sanitizeMessage(rpcError, config);
    }
  }
  const detail = sanitizeMessage(body.slice(0, 300), config);
  const message = detail
    ? `Remote MCP returned HTTP ${status}: ${detail}`
    : `Remote MCP returned HTTP ${status}.`;
  return reportBridgeFailure(hasId, id, message, stderr);
}

/** Forwards one JSON-RPC line to the remote MCP endpoint and returns the stdout line or null. */
export async function forwardMcpLine(
  line: string,
  config: McpBridgeConfig,
  fetchImpl: FetchLike = fetch,
  stderr: WritableLike = process.stderr,
): Promise<string | null> {
  const { hasId, id } = extractRequestId(line);
  let response: Response;
  try {
    response = await fetchImpl(config.url, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'CF-Access-Client-Id': config.clientId,
        'CF-Access-Client-Secret': config.clientSecret,
        ...(config.readonly ? { 'X-Eggers-Mcp-Mode': 'readonly' } : {}),
      },
      body: line,
    });
  } catch (error) {
    const reason = sanitizeMessage(error instanceof Error ? error.message : String(error), config);
    return reportBridgeFailure(hasId, id, `could not reach ${config.url}: ${reason}`, stderr);
  }

  if (response.status >= 300 && response.status < 400) {
    return reportBridgeFailure(
      hasId,
      id,
      `Remote endpoint redirected (HTTP ${response.status}); verify Cloudflare Access service token and policy.`,
      stderr,
    );
  }

  const rawBody = await response.text();
  const body = rawBody.trim();
  if (response.status === 202 || (response.ok && body === '')) {
    return null;
  }
  if (!response.ok) {
    return handleErrorStatus(response.status, body, hasId, id, config, stderr);
  }

  // Collapse pretty-printed JSON so stdio stays strictly one message per line.
  try {
    return JSON.stringify(JSON.parse(body));
  } catch {
    return reportBridgeFailure(
      hasId,
      id,
      `Remote MCP returned invalid JSON (HTTP ${response.status}).`,
      stderr,
    );
  }
}

/** Reads newline-delimited JSON-RPC from `stdin` and forwards each message sequentially. */
export async function runStdioBridge(
  stdin: AsyncIterable<string | Uint8Array>,
  stdout: WritableLike,
  stderr: WritableLike,
  config: McpBridgeConfig,
  fetchImpl: FetchLike = fetch,
): Promise<void> {
  const decoder = new TextDecoder();
  let buffer = '';
  const flushLine = async (raw: string) => {
    const line = raw.trim();
    if (!line) {
      return;
    }
    const answer = await forwardMcpLine(line, config, fetchImpl, stderr);
    if (answer !== null) {
      stdout.write(`${answer}\n`);
    }
  };
  for await (const chunk of stdin) {
    buffer += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      await flushLine(line);
      newline = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  await flushLine(buffer);
}

if (import.meta.main) {
  let config: McpBridgeConfig;
  try {
    config = bridgeConfigOf(process.env);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
  await runStdioBridge(process.stdin, process.stdout, process.stderr, config, fetch);
}
