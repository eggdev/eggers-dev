import { bankToolDefinitions } from '@/mcp/catalog-bank';
import { chatToolDefinitions } from '@/mcp/catalog-chat';
import { jobsToolDefinitions } from '@/mcp/catalog-jobs';
import { referencesToolDefinitions } from '@/mcp/catalog-references';
import type { ToolDefinition } from '@/mcp/protocol';

export const mcpModeHeader = 'x-eggers-mcp-mode';
const readOnlyForbiddenMessage = '403 Forbidden: MCP session is read-only';
export const invalidModeForbiddenMessage =
  '403 Forbidden: Unrecognized X-Eggers-Mcp-Mode header; expected readonly or readwrite.';

export const allMcpTools: ReadonlyArray<ToolDefinition> = [
  ...bankToolDefinitions,
  ...jobsToolDefinitions,
  ...chatToolDefinitions,
  ...referencesToolDefinitions,
];

/**
 * MCP tools permitted when `X-Eggers-Mcp-Mode: readonly` is active.
 * Every other MCP tool mutates Studio state or queues background jobs and is
 * rejected with HTTP 403 before reaching any command handler.
 */
const readOnlyToolNames: ReadonlySet<string> = new Set([
  'get_profile',
  'get_bank',
  'get_preferences',
  'get_linkedin',
  'list_companies',
  'list_jobs',
  'get_job',
  'get_resume',
  'list_visitor_chats',
  'list_introduction_requests',
  'list_references',
]);

const knownToolNames: ReadonlySet<string> = new Set(allMcpTools.map((tool) => tool.name));

export const readOnlyMcpTools: ReadonlyArray<ToolDefinition> = allMcpTools.filter((tool) =>
  readOnlyToolNames.has(tool.name),
);

export function isReadOnlyTool(name: string): boolean {
  return readOnlyToolNames.has(name);
}

export function isKnownWriteTool(name: string): boolean {
  return knownToolNames.has(name) && !readOnlyToolNames.has(name);
}

export type McpAccessMode = 'readwrite' | 'readonly' | 'invalid';

/**
 * Parses `X-Eggers-Mcp-Mode`. Unknown non-empty values return `'invalid'` so
 * header typos fail closed instead of silently granting write capability.
 */
export function parseMcpMode(raw: string | null | undefined): McpAccessMode {
  const normalized = raw?.trim().toLowerCase() ?? '';
  if (normalized === '' || normalized === 'readwrite') {
    return 'readwrite';
  }
  if (normalized === 'readonly') {
    return 'readonly';
  }
  return 'invalid';
}

export type ToolCallInspection = {
  readonly id: string | number | null;
  readonly hasId: boolean;
  readonly name: string;
};

function isPlainRecord(value: unknown): value is globalThis.Record<string, unknown> {
  return typeof value === 'object' && value !== null && !globalThis.Array.isArray(value);
}

function parseRpcId(
  record: globalThis.Record<string, unknown>,
): { readonly ok: true; readonly hasId: boolean; readonly id: string | number | null } | null {
  if (!Object.hasOwn(record, 'id')) {
    return { ok: true, hasId: false, id: null };
  }
  const rawId = record['id'];
  if (rawId === null || typeof rawId === 'string') {
    return { ok: true, hasId: true, id: rawId };
  }
  if (typeof rawId === 'number' && Number.isFinite(rawId)) {
    return { ok: true, hasId: true, id: rawId };
  }
  return null;
}

/** Inspects a raw JSON-RPC request body for a `tools/call` invocation. */
export function inspectToolCall(rawText: string): ToolCallInspection | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // Malformed JSON falls through to protocol.parseMessage for a -32700 error.
    return null;
  }
  if (!isPlainRecord(parsed) || parsed['jsonrpc'] !== '2.0' || parsed['method'] !== 'tools/call') {
    return null;
  }
  const idInfo = parseRpcId(parsed);
  const { params } = parsed;
  if (!idInfo || !isPlainRecord(params)) {
    return null;
  }
  const { name } = params;
  return typeof name === 'string' && name.trim() !== ''
    ? { id: idInfo.id, hasId: idInfo.hasId, name }
    : null;
}

export function readOnlyForbiddenPayload(
  id: string | number | null,
  message = readOnlyForbiddenMessage,
) {
  return {
    jsonrpc: '2.0' as const,
    id,
    error: { code: -32_003, message },
    reason: message,
  };
}
