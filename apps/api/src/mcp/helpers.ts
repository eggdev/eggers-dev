import type { Actor } from '@repo/identity/types/actor';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import type { EventLog } from '@repo/sync/service/event-log';
import * as Settle from '@repo/sync/service/settle';
import { Clock, Effect, Result } from 'effect';
import { SecureRandom } from 'effect/crypto';

import type { ToolCallOutput } from '@/mcp/protocol';

/** Map from command name to its validated server change handler. */
export type CommandMap<R = unknown> = ReadonlyMap<string, ServerChange<R>>;

export function buildCommandMap<R>(
  handlers: ReadonlyArray<ServerChange<R>>,
): ReadonlyMap<string, ServerChange<R>> {
  const map = new Map<string, ServerChange<R>>();
  for (const handler of handlers) {
    map.set(handler.name, handler);
  }
  return map;
}

export type CommandResult =
  | { readonly ok: true; readonly syncId: number }
  | { readonly ok: false; readonly code: string; readonly reason: string };

/**
 * Runs one studio command through `settle` so contract validation, access
 * checks, event-log commit, outbox enqueueing, and live Studio socket wakeups
 * execute identically to a browser sync push.
 */
export function runCommand<R>(
  commands: CommandMap<R>,
  command: string,
  input: globalThis.Record<string, unknown>,
  actor: Actor,
): Effect.Effect<CommandResult, never, R | EventLog> {
  return Effect.gen(function* () {
    const settled = yield* Settle.settle(
      commands.get(command),
      { id: SecureRandom.uuidV4Unsafe(), command, input },
      actor,
    ).pipe(Effect.result);
    if (Result.isFailure(settled)) {
      return {
        ok: false,
        code: 'unavailable',
        reason: `The database is temporarily unavailable (${settled.failure._tag}). Try again shortly.`,
      } satisfies CommandResult;
    }
    const outcome = settled.success;
    return outcome.status === 'accepted'
      ? ({ ok: true, syncId: outcome.syncId ?? 0 } satisfies CommandResult)
      : ({
          ok: false,
          code: outcome.code ?? 'rejected',
          reason: outcome.reason ?? 'The command was rejected.',
        } satisfies CommandResult);
  });
}

export const nowIso = Clock.currentTimeMillis.pipe(Effect.map((ms) => new Date(ms).toISOString()));

export function toolOk(data: Readonly<globalThis.Record<string, unknown>>): ToolCallOutput {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

export function toolErr(
  message: string,
  extra: Readonly<globalThis.Record<string, unknown>> = {},
): ToolCallOutput {
  const data = { error: message, ...extra };
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
    isError: true,
  };
}

/**
 * Computes field-level `{ before, after }` diffs for records written by an MCP
 * command, omitting `updatedAt` noise when other fields changed.
 */
export function changedFields(
  before: Readonly<globalThis.Record<string, unknown>> | null,
  after: Readonly<globalThis.Record<string, unknown>> | null,
): globalThis.Record<string, { readonly before: unknown; readonly after: unknown }> {
  if (!after) {
    return {};
  }
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after)]);
  const diff: globalThis.Record<string, { readonly before: unknown; readonly after: unknown }> = {};
  for (const key of keys) {
    const prev = before?.[key];
    const next = after[key];
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      diff[key] = { before: prev ?? null, after: next ?? null };
    }
  }
  if (Object.keys(diff).length > 1 && 'updatedAt' in diff) {
    delete diff['updatedAt'];
  }
  return diff;
}

export function reqString(args: globalThis.Record<string, unknown>, key: string): string | null {
  const value = args[key];
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export function optString(
  args: globalThis.Record<string, unknown>,
  key: string,
): string | undefined {
  const value = args[key];
  return typeof value === 'string' ? value : undefined;
}

export function optBool(
  args: globalThis.Record<string, unknown>,
  key: string,
): boolean | undefined {
  const value = args[key];
  return typeof value === 'boolean' ? value : undefined;
}

export function optInt(args: globalThis.Record<string, unknown>, key: string): number | undefined {
  const value = args[key];
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}

/** Returns the caller's own property value when present, preserving invalid values for contract validation. */
export function rawField(args: globalThis.Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(args, key) ? args[key] : undefined;
}

/** Copies only defined properties from `entries` into a new object. */
export function definedFields(
  entries: globalThis.Record<string, unknown>,
): globalThis.Record<string, unknown> {
  const out: globalThis.Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

export const recordOf = (value: unknown): Readonly<globalThis.Record<string, unknown>> | null =>
  value && typeof value === 'object' ? Object.fromEntries(Object.entries(value)) : null;
