import * as PublicChat from '@repo/chat/contract/public-chat';
import * as VisitorChatsService from '@repo/chat/service/visitor-chats';
import type { Actor } from '@repo/identity/types/actor';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';

import * as Helpers from '@/mcp/helpers';

const defaultMcpLimit = 25;
const maxMcpLimit = 100;

function parseSinceMs(args: globalThis.Record<string, unknown>) {
  if (!Object.hasOwn(args, 'sinceMs') || args['sinceMs'] === undefined) {
    return { ok: true as const, value: undefined };
  }
  const raw = args['sinceMs'];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return {
      ok: false as const,
      error: Helpers.toolErr('`sinceMs` must be a non-negative epoch millisecond number.'),
    };
  }
  return { ok: true as const, value: Math.trunc(raw) };
}

function parseFilter(args: globalThis.Record<string, unknown>) {
  if (!Object.hasOwn(args, 'filter') || args['filter'] === undefined) {
    return { ok: true as const, value: undefined };
  }
  const raw = args['filter'];
  const match = PublicChat.visitorChatFilters.find((value) => value === raw);
  if (!match) {
    return {
      ok: false as const,
      error: Helpers.toolErr(
        `\`filter\` must be one of: ${PublicChat.visitorChatFilters.join(', ')}.`,
      ),
    };
  }
  return { ok: true as const, value: match };
}

function parseIncludeOwner(args: globalThis.Record<string, unknown>) {
  if (!Object.hasOwn(args, 'includeOwner') || args['includeOwner'] === undefined) {
    return { ok: true as const, value: false };
  }
  const raw = args['includeOwner'];
  if (typeof raw !== 'boolean') {
    return {
      ok: false as const,
      error: Helpers.toolErr('`includeOwner` must be a boolean.'),
    };
  }
  return { ok: true as const, value: raw };
}

function parseLimit(args: globalThis.Record<string, unknown>) {
  if (!Object.hasOwn(args, 'limit') || args['limit'] === undefined) {
    return { ok: true as const, value: defaultMcpLimit };
  }
  const raw = args['limit'];
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > maxMcpLimit) {
    return {
      ok: false as const,
      error: Helpers.toolErr(`\`limit\` must be an integer between 1 and ${maxMcpLimit}.`),
    };
  }
  return { ok: true as const, value: raw };
}

function parseOptionalId(args: globalThis.Record<string, unknown>, field: 'visitor' | 'turnId') {
  if (!Object.hasOwn(args, field) || args[field] === undefined) {
    return { ok: true as const, value: undefined };
  }
  const raw = args[field];
  if (typeof raw !== 'string') {
    return {
      ok: false as const,
      error: Helpers.toolErr(`\`${field}\` must be a non-empty string.`),
    };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false as const,
      error: Helpers.toolErr(`\`${field}\` must be a non-empty string.`),
    };
  }
  return { ok: true as const, value: trimmed };
}

export function runChatTool(name: string, args: globalThis.Record<string, unknown>, actor: Actor) {
  if (name === 'list_visitor_chats') {
    return Effect.gen(function* () {
      const since = parseSinceMs(args);
      if (!since.ok) {
        return since.error;
      }
      const filter = parseFilter(args);
      if (!filter.ok) {
        return filter.error;
      }
      const includeOwner = parseIncludeOwner(args);
      if (!includeOwner.ok) {
        return includeOwner.error;
      }
      const limit = parseLimit(args);
      if (!limit.ok) {
        return limit.error;
      }
      const db = yield* Database2.Database;
      const result = yield* VisitorChatsService.listVisitorChats(db, actor.organizationId, {
        sinceMs: since.value,
        filter: filter.value,
        includeOwner: includeOwner.value,
        limit: limit.value,
      });
      return Helpers.toolOk({
        summary: result.summary,
        turns: result.turns,
      });
    });
  }
  if (name === 'mark_visitor_owner') {
    return Effect.gen(function* () {
      const { isOwner } = args;
      if (typeof isOwner !== 'boolean') {
        return Helpers.toolErr('`isOwner` must be a boolean.');
      }
      const visitor = parseOptionalId(args, 'visitor');
      if (!visitor.ok) {
        return visitor.error;
      }
      const turnId = parseOptionalId(args, 'turnId');
      if (!turnId.ok) {
        return turnId.error;
      }
      if (!visitor.value && !turnId.value) {
        return Helpers.toolErr('Provide `visitor` or `turnId` alongside `isOwner`.');
      }
      const db = yield* Database2.Database;
      const updated = yield* VisitorChatsService.markVisitorOwner(db, actor.organizationId, {
        ...(visitor.value ? { visitor: visitor.value } : {}),
        ...(turnId.value ? { turnId: turnId.value } : {}),
        isOwner,
      });
      return Helpers.toolOk({ updated, isOwner });
    });
  }
  return null;
}
