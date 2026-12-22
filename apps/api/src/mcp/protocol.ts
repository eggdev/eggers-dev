import { Effect } from 'effect';

/** Supported MCP protocol versions, preferred first. */
const supportedVersions = ['2025-03-26', '2025-06-18', '2024-11-05'] as const;
const defaultVersion = supportedVersions[0];

const parseErrorCode = -32_700;
const invalidRequestCode = -32_600;
const methodNotFoundCode = -32_601;
const invalidParamsCode = -32_602;
const internalErrorCode = -32_603;

type JsonRpcId = string | number | null;

export type ToolDefinition = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Readonly<globalThis.Record<string, unknown>>;
};

export type ToolCallOutput = {
  readonly content: ReadonlyArray<{ readonly type: 'text'; readonly text: string }>;
  readonly structuredContent: Readonly<globalThis.Record<string, unknown>>;
  readonly isError?: boolean;
};

export type McpHttpResult =
  | { readonly status: 202; readonly body: null }
  | { readonly status: 200 | 400; readonly body: Readonly<globalThis.Record<string, unknown>> };

function jsonRpcResult(id: JsonRpcId, result: unknown): McpHttpResult {
  return { status: 200, body: { jsonrpc: '2.0', id, result } };
}

function jsonRpcError(
  status: 200 | 400,
  id: JsonRpcId,
  code: number,
  message: string,
): McpHttpResult {
  return { status, body: { jsonrpc: '2.0', id, error: { code, message } } };
}

function isPlainObject(value: unknown): value is globalThis.Record<string, unknown> {
  return typeof value === 'object' && value !== null && !globalThis.Array.isArray(value);
}

function isValidId(value: unknown): value is JsonRpcId {
  return (
    value === null ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

function negotiateVersion(params: globalThis.Record<string, unknown>): string {
  const { protocolVersion: requested } = params;
  if (typeof requested === 'string' && supportedVersions.some((item) => item === requested)) {
    return requested;
  }
  return defaultVersion;
}

type ParsedRequest = {
  readonly method: string;
  readonly id: JsonRpcId;
  readonly isNotification: boolean;
  readonly params: globalThis.Record<string, unknown>;
};

function parseEnvelope(rawText: string): ParsedRequest | McpHttpResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return jsonRpcError(400, null, parseErrorCode, 'Invalid JSON body.');
  }
  if (
    !isPlainObject(parsed) ||
    parsed['jsonrpc'] !== '2.0' ||
    typeof parsed['method'] !== 'string'
  ) {
    return jsonRpcError(400, null, invalidRequestCode, 'Expected a JSON-RPC 2.0 request object.');
  }
  const hasId = Object.hasOwn(parsed, 'id');
  const rawId = parsed['id'];
  if (hasId && !isValidId(rawId)) {
    return jsonRpcError(
      400,
      null,
      invalidRequestCode,
      'JSON-RPC `id` must be a string, number, or null.',
    );
  }
  const id: JsonRpcId = hasId && isValidId(rawId) ? rawId : null;
  const rawParams = parsed['params'] === undefined ? {} : parsed['params'];
  if (!isPlainObject(rawParams)) {
    return hasId
      ? jsonRpcError(200, id, invalidParamsCode, '`params` must be an object.')
      : { status: 202, body: null };
  }
  return {
    method: parsed['method'],
    id,
    isNotification: !hasId,
    params: rawParams,
  };
}

/**
 * Handles one stateless MCP Streamable HTTP JSON-RPC 2.0 POST body.
 * Supports `initialize`, `notifications/*`, `ping`, `tools/list`, and
 * `tools/call`. Batch arrays are rejected with `-32600` so every request
 * maps cleanly to one response or `202` notification acknowledgement.
 */
export function handleMcpMessage<E, R>(
  rawText: string,
  tools: ReadonlyArray<ToolDefinition>,
  runTool: (
    name: string,
    args: globalThis.Record<string, unknown>,
  ) => Effect.Effect<ToolCallOutput | 'unknown-tool', E, R>,
): Effect.Effect<McpHttpResult, never, R> {
  const envelope = parseEnvelope(rawText);
  if ('status' in envelope) {
    return Effect.succeed(envelope);
  }
  if (envelope.isNotification) {
    return Effect.succeed({ status: 202, body: null });
  }
  const { id, method, params } = envelope;
  const methodHandlers: Readonly<
    globalThis.Record<string, () => Effect.Effect<McpHttpResult, never, R>>
  > = {
    initialize: () =>
      Effect.succeed(
        jsonRpcResult(id, {
          protocolVersion: negotiateVersion(params),
          capabilities: { tools: {} },
          serverInfo: { name: 'eggers-dev-studio', version: '1.0.0' },
        }),
      ),
    ping: () => Effect.succeed(jsonRpcResult(id, {})),
    'tools/list': () => Effect.succeed(jsonRpcResult(id, { tools })),
    'tools/call': () => {
      const { name } = params;
      if (typeof name !== 'string' || name.trim() === '') {
        return Effect.succeed(
          jsonRpcError(200, id, invalidParamsCode, 'tools/call requires a string `name`.'),
        );
      }
      const rawArgs = params['arguments'] === undefined ? {} : params['arguments'];
      if (!isPlainObject(rawArgs)) {
        return Effect.succeed(
          jsonRpcError(200, id, invalidParamsCode, 'tools/call `arguments` must be an object.'),
        );
      }
      return runTool(name, rawArgs).pipe(
        Effect.map((outcome) =>
          outcome === 'unknown-tool'
            ? jsonRpcError(200, id, invalidParamsCode, `Unknown tool: ${name}`)
            : jsonRpcResult(id, outcome),
        ),
        Effect.catchCause((cause) =>
          Effect.logError(`MCP tool ${name} failed unexpectedly.`, String(cause)).pipe(
            Effect.as(jsonRpcError(200, id, internalErrorCode, 'Internal tool error.')),
          ),
        ),
      );
    },
  };
  const handler = Object.hasOwn(methodHandlers, method) ? methodHandlers[method] : undefined;
  return handler
    ? handler()
    : Effect.succeed(jsonRpcError(200, id, methodNotFoundCode, `Method not found: ${method}`));
}
