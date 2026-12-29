import type { Actor } from '@repo/identity/types/actor';
import * as PublicReferences from '@repo/references/contract/public-references';
import * as ReferencesService from '@repo/references/service/references-service';
import * as Database2 from '@repo/sync/service/database';
import type { EventLog } from '@repo/sync/service/event-log';
import { Effect } from 'effect';
import { SecureRandom } from 'effect/crypto';

import * as Helpers from '@/mcp/helpers';
import type { ToolCallOutput } from '@/mcp/protocol';

const defaultMcpLimit = 25;
const maxMcpLimit = 100;

function parseStatusFilter(args: globalThis.Record<string, unknown>) {
  if (!Object.hasOwn(args, 'status') || args['status'] === undefined) {
    return { ok: true as const, value: 'pending' as const };
  }
  const raw = args['status'];
  const match = PublicReferences.introRequestStatusFilters.find((value) => value === raw);
  if (!match) {
    return {
      ok: false as const,
      error: Helpers.toolErr('`status` must be one of: pending, approved, sent, declined, all.'),
    };
  }
  return { ok: true as const, value: match };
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

function handleManageReference<R>(
  args: globalThis.Record<string, unknown>,
  commands: Helpers.CommandMap<R>,
  actor: Actor,
): Effect.Effect<ToolCallOutput, never, R | Database2.Database | EventLog> {
  return Effect.gen(function* () {
    const operation = Helpers.reqString(args, 'operation');
    if (operation !== 'add' && operation !== 'edit' && operation !== 'remove') {
      return Helpers.toolErr('`operation` must be add, edit, or remove.');
    }
    if (operation === 'add') {
      const name = Helpers.reqString(args, 'name');
      const title = Helpers.reqString(args, 'title');
      const employer = Helpers.reqString(args, 'employer');
      const email = Helpers.reqString(args, 'email');
      if (!name || !title || !employer || !email) {
        return Helpers.toolErr(
          'Adding a reference requires `name`, `title`, `employer`, and `email`.',
        );
      }
      const id = Helpers.optString(args, 'id')?.trim() || SecureRandom.uuidV4Unsafe();
      const at = yield* Helpers.nowIso;
      const result = yield* Helpers.runCommand(
        commands,
        'references/add-reference',
        Helpers.definedFields({
          id,
          name,
          title,
          employer,
          email,
          sortOrder: Helpers.optInt(args, 'sortOrder'),
          at,
        }),
        actor,
      );
      if (!result.ok) {
        return Helpers.toolErr(result.reason, { code: result.code });
      }
      return Helpers.toolOk({ operation: 'add', id, syncId: result.syncId });
    }
    const id = Helpers.reqString(args, 'id');
    if (!id) {
      return Helpers.toolErr(`\`id\` is required for operation=${operation}.`);
    }
    if (operation === 'remove') {
      const result = yield* Helpers.runCommand(
        commands,
        'references/remove-reference',
        { id },
        actor,
      );
      if (!result.ok) {
        return Helpers.toolErr(result.reason, { code: result.code });
      }
      return Helpers.toolOk({ operation: 'remove', id, syncId: result.syncId });
    }
    const at = yield* Helpers.nowIso;
    const result = yield* Helpers.runCommand(
      commands,
      'references/edit-reference',
      Helpers.definedFields({
        id,
        name: Helpers.rawField(args, 'name'),
        title: Helpers.rawField(args, 'title'),
        employer: Helpers.rawField(args, 'employer'),
        email: Helpers.rawField(args, 'email'),
        sortOrder: Helpers.rawField(args, 'sortOrder'),
        at,
      }),
      actor,
    );
    if (!result.ok) {
      return Helpers.toolErr(result.reason, { code: result.code });
    }
    return Helpers.toolOk({ operation: 'edit', id, syncId: result.syncId });
  });
}

export function runReferencesTool<R>(
  name: string,
  args: globalThis.Record<string, unknown>,
  commands: Helpers.CommandMap<R>,
  actor: Actor,
): Effect.Effect<ToolCallOutput, unknown, R | Database2.Database | EventLog> | null {
  if (name === 'list_introduction_requests') {
    return Effect.gen(function* () {
      const status = parseStatusFilter(args);
      if (!status.ok) {
        return status.error;
      }
      const limit = parseLimit(args);
      if (!limit.ok) {
        return limit.error;
      }
      const db = yield* Database2.Database;
      const result = yield* ReferencesService.listIntroductionRequests(db, actor.organizationId, {
        status: status.value,
        limit: limit.value,
      });
      return Helpers.toolOk({
        summary: result.summary,
        requests: result.requests,
      });
    });
  }
  if (name === 'set_introduction_request_status') {
    return Effect.gen(function* () {
      const id = Helpers.reqString(args, 'id');
      if (!id) {
        return Helpers.toolErr('`id` is required.');
      }
      const rawStatus = Helpers.reqString(args, 'status');
      const status = PublicReferences.introRequestStatuses.find((value) => value === rawStatus);
      if (!status) {
        return Helpers.toolErr('`status` must be one of: pending, approved, sent, declined.');
      }
      const at = yield* Helpers.nowIso;
      const result = yield* Helpers.runCommand(
        commands,
        'references/set-intro-status',
        { id, status, at },
        actor,
      );
      if (!result.ok) {
        return Helpers.toolErr(result.reason, { code: result.code });
      }
      return Helpers.toolOk({ id, status, syncId: result.syncId });
    });
  }
  if (name === 'list_references') {
    return Effect.gen(function* () {
      const db = yield* Database2.Database;
      const references = yield* ReferencesService.listOwnerReferences(db, actor.organizationId);
      return Helpers.toolOk({ references });
    });
  }
  if (name === 'manage_reference') {
    return handleManageReference(args, commands, actor);
  }
  return null;
}
