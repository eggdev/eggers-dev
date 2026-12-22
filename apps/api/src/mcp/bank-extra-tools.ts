import * as Bank from '@repo/bank/contract/bank';
import * as Technologies from '@repo/bank/contract/technologies';
import { importBankBlock } from '@repo/bank/service/bank-import';
import * as StudioBank from '@repo/bank/service/studio-bank';
import type { Actor } from '@repo/identity/types/actor';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';
import { SecureRandom } from 'effect/crypto';

import * as Helpers from '@/mcp/helpers';
import type { CommandMap } from '@/mcp/helpers';

function technologyCommandOf(op: 'confirm' | 'dismiss' | 'remove'): string {
  if (op === 'confirm') {
    return 'bank/confirm-technology';
  }
  return op === 'dismiss' ? 'bank/dismiss-technology' : 'bank/remove-technology';
}

export function runBankExtraTool<R>(
  name: string,
  args: globalThis.Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  const { organizationId } = actor;
  const handlers = {
    manage_education: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const op = Helpers.reqString(args, 'operation');
        const at = yield* Helpers.nowIso;
        const beforeBank = yield* StudioBank.readStudioBank(db, organizationId);
        if (op === 'delete') {
          const id = Helpers.reqString(args, 'id');
          if (!id) {
            return Helpers.toolErr('`id` is required to delete an education record.');
          }
          const before = beforeBank.education.find((item) => item.id === id) ?? null;
          if (!before) {
            return Helpers.toolOk({ deleted: false, id, note: 'Education record not found.' });
          }
          const res = yield* Helpers.runCommand(commands, 'bank/delete-education', { id }, actor);
          return res.ok
            ? Helpers.toolOk({ deleted: true, id, syncId: res.syncId, before })
            : Helpers.toolErr(res.reason, { code: res.code });
        }
        if (op !== 'add' && op !== 'edit') {
          return Helpers.toolErr('`operation` must be add, edit, or delete.');
        }
        const id =
          op === 'add'
            ? (Helpers.optString(args, 'id') ?? SecureRandom.uuidV4Unsafe())
            : Helpers.reqString(args, 'id');
        if (!id) {
          return Helpers.toolErr('`id` is required to edit an education record.');
        }
        const before = beforeBank.education.find((item) => item.id === id) ?? null;
        const input = Helpers.definedFields({
          id,
          school: Helpers.optString(args, 'school'),
          degree: Helpers.optString(args, 'degree'),
          field: Helpers.optString(args, 'field'),
          start: Helpers.optString(args, 'start'),
          end: Helpers.optString(args, 'end'),
          honors: Helpers.optString(args, 'honors'),
          private: op === 'add' ? Helpers.optBool(args, 'private') : undefined,
          at,
        });
        const command = op === 'add' ? 'bank/add-education' : 'bank/edit-education';
        const res = yield* Helpers.runCommand(commands, command, input, actor);
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const afterBank = yield* StudioBank.readStudioBank(db, organizationId);
        const after = afterBank.education.find((item) => item.id === id) ?? null;
        return Helpers.toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
          education: after,
        });
      }),
    manage_certification: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const op = Helpers.reqString(args, 'operation');
        const at = yield* Helpers.nowIso;
        const beforeBank = yield* StudioBank.readStudioBank(db, organizationId);
        if (op === 'delete') {
          const id = Helpers.reqString(args, 'id');
          if (!id) {
            return Helpers.toolErr('`id` is required to delete a certification.');
          }
          const before = beforeBank.certifications.find((item) => item.id === id) ?? null;
          if (!before) {
            return Helpers.toolOk({ deleted: false, id, note: 'Certification not found.' });
          }
          const res = yield* Helpers.runCommand(
            commands,
            'bank/delete-certification',
            { id },
            actor,
          );
          return res.ok
            ? Helpers.toolOk({ deleted: true, id, syncId: res.syncId, before })
            : Helpers.toolErr(res.reason, { code: res.code });
        }
        if (op !== 'add' && op !== 'edit') {
          return Helpers.toolErr('`operation` must be add, edit, or delete.');
        }
        const id =
          op === 'add'
            ? (Helpers.optString(args, 'id') ?? SecureRandom.uuidV4Unsafe())
            : Helpers.reqString(args, 'id');
        if (!id) {
          return Helpers.toolErr('`id` is required to edit a certification.');
        }
        const before = beforeBank.certifications.find((item) => item.id === id) ?? null;
        const input = Helpers.definedFields({
          id,
          name: Helpers.optString(args, 'name'),
          issuer: Helpers.optString(args, 'issuer'),
          year: Helpers.optString(args, 'year'),
          expires: Helpers.optString(args, 'expires'),
          link: Helpers.optString(args, 'link'),
          private: op === 'add' ? Helpers.optBool(args, 'private') : undefined,
          at,
        });
        const command = op === 'add' ? 'bank/add-certification' : 'bank/edit-certification';
        const res = yield* Helpers.runCommand(commands, command, input, actor);
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const afterBank = yield* StudioBank.readStudioBank(db, organizationId);
        const after = afterBank.certifications.find((item) => item.id === id) ?? null;
        return Helpers.toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
          certification: after,
        });
      }),
    mark_private: () =>
      Effect.gen(function* () {
        const record = Helpers.reqString(args, 'record');
        const id = Helpers.reqString(args, 'id');
        const isPrivate = Helpers.optBool(args, 'private');
        if (!record || !id || isPrivate === undefined) {
          return Helpers.toolErr('`record`, `id`, and boolean `private` are required.');
        }
        const res = yield* Helpers.runCommand(
          commands,
          'bank/mark-private',
          { record, id, private: isPrivate, at: yield* Helpers.nowIso },
          actor,
        );
        return res.ok
          ? Helpers.toolOk({ record, id, private: isPrivate, syncId: res.syncId })
          : Helpers.toolErr(res.reason, { code: res.code });
      }),
    manage_technology: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const op = Helpers.reqString(args, 'operation');
        const at = yield* Helpers.nowIso;
        if (op === 'add') {
          const projectId = Helpers.reqString(args, 'projectId');
          const rawName = Helpers.reqString(args, 'name');
          const tech = rawName ? Technologies.technologyOf(rawName) : null;
          if (!projectId || !tech) {
            return Helpers.toolErr('`projectId` and a valid technology `name` are required.');
          }
          const id = Bank.technologyIdOf(projectId, tech.key);
          const res = yield* Helpers.runCommand(
            commands,
            'bank/add-technology',
            { projectId, key: tech.key, name: tech.name, at },
            actor,
          );
          if (!res.ok) {
            return Helpers.toolErr(res.reason, { code: res.code });
          }
          const bank = yield* StudioBank.readStudioBank(db, organizationId);
          return Helpers.toolOk({
            id,
            operation: op,
            syncId: res.syncId,
            technology: bank.technologies.find((item) => item.id === id) ?? null,
          });
        }
        if (op !== 'confirm' && op !== 'dismiss' && op !== 'remove') {
          return Helpers.toolErr('`operation` must be add, confirm, dismiss, or remove.');
        }
        let id = Helpers.optString(args, 'id');
        if (!id) {
          const projectId = Helpers.reqString(args, 'projectId');
          const rawName = Helpers.reqString(args, 'name');
          const tech = rawName ? Technologies.technologyOf(rawName) : null;
          if (!projectId || !tech) {
            return Helpers.toolErr('Pass either `id` or both `projectId` and `name`.');
          }
          id = Bank.technologyIdOf(projectId, tech.key);
        }
        const res = yield* Helpers.runCommand(commands, technologyCommandOf(op), { id, at }, actor);
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const bank = yield* StudioBank.readStudioBank(db, organizationId);
        return Helpers.toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          technology: bank.technologies.find((item) => item.id === id) ?? null,
        });
      }),
    manage_suggestion: () =>
      Effect.gen(function* () {
        const op = Helpers.reqString(args, 'operation');
        const at = yield* Helpers.nowIso;
        if (op === 'suggest') {
          const part = Helpers.reqString(args, 'part');
          const recordId = Helpers.reqString(args, 'recordId');
          if (!part || !recordId) {
            return Helpers.toolErr('`part` and `recordId` are required to suggest wording.');
          }
          const res = yield* Helpers.runCommand(
            commands,
            'bank/suggest-wording',
            { part, recordId, at },
            actor,
          );
          return res.ok
            ? Helpers.toolOk({ operation: op, part, recordId, queued: true, syncId: res.syncId })
            : Helpers.toolErr(res.reason, { code: res.code });
        }
        if (op === 'accept') {
          const id = Helpers.reqString(args, 'id');
          const text = Helpers.optString(args, 'text');
          if (!id || text === undefined) {
            return Helpers.toolErr('`id` and `text` are required to accept a suggestion.');
          }
          const res = yield* Helpers.runCommand(
            commands,
            'bank/accept-suggestion',
            { id, text, at },
            actor,
          );
          return res.ok
            ? Helpers.toolOk({ operation: op, id, syncId: res.syncId })
            : Helpers.toolErr(res.reason, { code: res.code });
        }
        if (op === 'dismiss') {
          const id = Helpers.reqString(args, 'id');
          if (!id) {
            return Helpers.toolErr('`id` is required to dismiss a suggestion.');
          }
          const res = yield* Helpers.runCommand(commands, 'bank/dismiss-suggestion', { id }, actor);
          return res.ok
            ? Helpers.toolOk({ operation: op, id, syncId: res.syncId })
            : Helpers.toolErr(res.reason, { code: res.code });
        }
        return Helpers.toolErr('`operation` must be suggest, accept, or dismiss.');
      }),
    import_bank_block: () =>
      Effect.gen(function* () {
        const rawBlock = args['block'];
        const rawText = Helpers.optString(args, 'text');
        let text: string;
        if (rawBlock !== undefined) {
          if (
            typeof rawBlock !== 'object' ||
            rawBlock === null ||
            globalThis.Array.isArray(rawBlock)
          ) {
            return Helpers.toolErr('`block` must be a JSON object.');
          }
          text = JSON.stringify(rawBlock);
        } else if (rawText !== undefined && rawText.trim() !== '') {
          text = rawText;
        } else {
          return Helpers.toolErr('Provide either `block` or `text`.');
        }
        const result = yield* importBankBlock(
          actor,
          {
            text,
            roleId: Helpers.optString(args, 'roleId'),
            dryRun: Helpers.optBool(args, 'dryRun') ?? false,
          },
          { base: SecureRandom.uuidV4Unsafe(), at: yield* Helpers.nowIso },
        );
        if (!result.found) {
          return Helpers.toolErr('The requested roleId was not found.', { roles: result.roles });
        }
        if (result.body.problem) {
          return Helpers.toolErr(result.body.problem, { result: result.body });
        }
        return Helpers.toolOk(result.body);
      }),
  };
  const handler = Object.entries(handlers).find(([key]) => key === name)?.[1];
  if (handler) {
    return handler();
  }
  return null;
}
