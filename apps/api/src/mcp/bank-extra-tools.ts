import { technologyIdOf } from '@repo/bank/contract/bank';
import { technologyOf } from '@repo/bank/contract/technologies';
import { importBankBlock } from '@repo/bank/service/bank-import';
import { readStudioBank } from '@repo/bank/service/studio-bank';
import type { Actor } from '@repo/identity/types/actor';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

import {
  changedFields,
  definedFields,
  nowIso,
  optBool,
  optString,
  recordOf,
  reqString,
  runCommand,
  toolErr,
  toolOk,
} from '@/mcp/helpers';
import type { CommandMap } from '@/mcp/helpers';

function technologyCommandOf(op: 'confirm' | 'dismiss' | 'remove'): string {
  if (op === 'confirm') {
    return 'bank/confirm-technology';
  }
  return op === 'dismiss' ? 'bank/dismiss-technology' : 'bank/remove-technology';
}

export function runBankExtraTool<R>(
  name: string,
  args: Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  const { organizationId } = actor;
  switch (name) {
    case 'manage_education': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const op = reqString(args, 'operation');
        const at = yield* nowIso;
        const beforeBank = yield* readStudioBank(db, organizationId);
        if (op === 'delete') {
          const id = reqString(args, 'id');
          if (!id) {
            return toolErr('`id` is required to delete an education record.');
          }
          const before = beforeBank.education.find((item) => item.id === id) ?? null;
          if (!before) {
            return toolOk({ deleted: false, id, note: 'Education record not found.' });
          }
          const res = yield* runCommand(commands, 'bank/delete-education', { id }, actor);
          return res.ok
            ? toolOk({ deleted: true, id, syncId: res.syncId, before })
            : toolErr(res.reason, { code: res.code });
        }
        if (op !== 'add' && op !== 'edit') {
          return toolErr('`operation` must be add, edit, or delete.');
        }
        const id =
          op === 'add' ? (optString(args, 'id') ?? crypto.randomUUID()) : reqString(args, 'id');
        if (!id) {
          return toolErr('`id` is required to edit an education record.');
        }
        const before = beforeBank.education.find((item) => item.id === id) ?? null;
        const input = definedFields({
          id,
          school: optString(args, 'school'),
          degree: optString(args, 'degree'),
          field: optString(args, 'field'),
          start: optString(args, 'start'),
          end: optString(args, 'end'),
          honors: optString(args, 'honors'),
          private: op === 'add' ? optBool(args, 'private') : undefined,
          at,
        });
        const command = op === 'add' ? 'bank/add-education' : 'bank/edit-education';
        const res = yield* runCommand(commands, command, input, actor);
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const afterBank = yield* readStudioBank(db, organizationId);
        const after = afterBank.education.find((item) => item.id === id) ?? null;
        return toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: changedFields(recordOf(before), recordOf(after)),
          education: after,
        });
      });
    }
    case 'manage_certification': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const op = reqString(args, 'operation');
        const at = yield* nowIso;
        const beforeBank = yield* readStudioBank(db, organizationId);
        if (op === 'delete') {
          const id = reqString(args, 'id');
          if (!id) {
            return toolErr('`id` is required to delete a certification.');
          }
          const before = beforeBank.certifications.find((item) => item.id === id) ?? null;
          if (!before) {
            return toolOk({ deleted: false, id, note: 'Certification not found.' });
          }
          const res = yield* runCommand(commands, 'bank/delete-certification', { id }, actor);
          return res.ok
            ? toolOk({ deleted: true, id, syncId: res.syncId, before })
            : toolErr(res.reason, { code: res.code });
        }
        if (op !== 'add' && op !== 'edit') {
          return toolErr('`operation` must be add, edit, or delete.');
        }
        const id =
          op === 'add' ? (optString(args, 'id') ?? crypto.randomUUID()) : reqString(args, 'id');
        if (!id) {
          return toolErr('`id` is required to edit a certification.');
        }
        const before = beforeBank.certifications.find((item) => item.id === id) ?? null;
        const input = definedFields({
          id,
          name: optString(args, 'name'),
          issuer: optString(args, 'issuer'),
          year: optString(args, 'year'),
          expires: optString(args, 'expires'),
          link: optString(args, 'link'),
          private: op === 'add' ? optBool(args, 'private') : undefined,
          at,
        });
        const command = op === 'add' ? 'bank/add-certification' : 'bank/edit-certification';
        const res = yield* runCommand(commands, command, input, actor);
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const afterBank = yield* readStudioBank(db, organizationId);
        const after = afterBank.certifications.find((item) => item.id === id) ?? null;
        return toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: changedFields(recordOf(before), recordOf(after)),
          certification: after,
        });
      });
    }
    case 'mark_private': {
      return Effect.gen(function* () {
        const record = reqString(args, 'record');
        const id = reqString(args, 'id');
        const isPrivate = optBool(args, 'private');
        if (!record || !id || isPrivate === undefined) {
          return toolErr('`record`, `id`, and boolean `private` are required.');
        }
        const res = yield* runCommand(
          commands,
          'bank/mark-private',
          { record, id, private: isPrivate, at: yield* nowIso },
          actor,
        );
        return res.ok
          ? toolOk({ record, id, private: isPrivate, syncId: res.syncId })
          : toolErr(res.reason, { code: res.code });
      });
    }
    case 'manage_technology': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const op = reqString(args, 'operation');
        const at = yield* nowIso;
        if (op === 'add') {
          const projectId = reqString(args, 'projectId');
          const rawName = reqString(args, 'name');
          const tech = rawName ? technologyOf(rawName) : null;
          if (!projectId || !tech) {
            return toolErr('`projectId` and a valid technology `name` are required.');
          }
          const id = technologyIdOf(projectId, tech.key);
          const res = yield* runCommand(
            commands,
            'bank/add-technology',
            { projectId, key: tech.key, name: tech.name, at },
            actor,
          );
          if (!res.ok) {
            return toolErr(res.reason, { code: res.code });
          }
          const bank = yield* readStudioBank(db, organizationId);
          return toolOk({
            id,
            operation: op,
            syncId: res.syncId,
            technology: bank.technologies.find((item) => item.id === id) ?? null,
          });
        }
        if (op !== 'confirm' && op !== 'dismiss' && op !== 'remove') {
          return toolErr('`operation` must be add, confirm, dismiss, or remove.');
        }
        let id = optString(args, 'id');
        if (!id) {
          const projectId = reqString(args, 'projectId');
          const rawName = reqString(args, 'name');
          const tech = rawName ? technologyOf(rawName) : null;
          if (!projectId || !tech) {
            return toolErr('Pass either `id` or both `projectId` and `name`.');
          }
          id = technologyIdOf(projectId, tech.key);
        }
        const res = yield* runCommand(commands, technologyCommandOf(op), { id, at }, actor);
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const bank = yield* readStudioBank(db, organizationId);
        return toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          technology: bank.technologies.find((item) => item.id === id) ?? null,
        });
      });
    }
    case 'manage_suggestion': {
      return Effect.gen(function* () {
        const op = reqString(args, 'operation');
        const at = yield* nowIso;
        if (op === 'suggest') {
          const part = reqString(args, 'part');
          const recordId = reqString(args, 'recordId');
          if (!part || !recordId) {
            return toolErr('`part` and `recordId` are required to suggest wording.');
          }
          const res = yield* runCommand(
            commands,
            'bank/suggest-wording',
            { part, recordId, at },
            actor,
          );
          return res.ok
            ? toolOk({ operation: op, part, recordId, queued: true, syncId: res.syncId })
            : toolErr(res.reason, { code: res.code });
        }
        if (op === 'accept') {
          const id = reqString(args, 'id');
          const text = optString(args, 'text');
          if (!id || text === undefined) {
            return toolErr('`id` and `text` are required to accept a suggestion.');
          }
          const res = yield* runCommand(
            commands,
            'bank/accept-suggestion',
            { id, text, at },
            actor,
          );
          return res.ok
            ? toolOk({ operation: op, id, syncId: res.syncId })
            : toolErr(res.reason, { code: res.code });
        }
        if (op === 'dismiss') {
          const id = reqString(args, 'id');
          if (!id) {
            return toolErr('`id` is required to dismiss a suggestion.');
          }
          const res = yield* runCommand(commands, 'bank/dismiss-suggestion', { id }, actor);
          return res.ok
            ? toolOk({ operation: op, id, syncId: res.syncId })
            : toolErr(res.reason, { code: res.code });
        }
        return toolErr('`operation` must be suggest, accept, or dismiss.');
      });
    }
    case 'import_bank_block': {
      return Effect.gen(function* () {
        const rawBlock = args.block;
        const rawText = optString(args, 'text');
        let text: string;
        if (rawBlock !== undefined) {
          if (typeof rawBlock !== 'object' || rawBlock === null || Array.isArray(rawBlock)) {
            return toolErr('`block` must be a JSON object.');
          }
          text = JSON.stringify(rawBlock);
        } else if (rawText !== undefined && rawText.trim() !== '') {
          text = rawText;
        } else {
          return toolErr('Provide either `block` or `text`.');
        }
        const result = yield* importBankBlock(
          actor,
          { text, roleId: optString(args, 'roleId'), dryRun: optBool(args, 'dryRun') ?? false },
          { base: crypto.randomUUID(), at: yield* nowIso },
        );
        if (!result.found) {
          return toolErr('The requested roleId was not found.', { roles: result.roles });
        }
        if (result.body.problem) {
          return toolErr(result.body.problem, { result: result.body });
        }
        return toolOk(result.body);
      });
    }
    default: {
      return null;
    }
  }
}
