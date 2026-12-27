import * as Coach from '@repo/bank/contract/coach';
import * as StudioBank from '@repo/bank/service/studio-bank';
import type { Actor } from '@repo/identity/types/actor';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';
import { SecureRandom } from 'effect/crypto';

import { runBankExtraTool } from '@/mcp/bank-extra-tools';
import * as Helpers from '@/mcp/helpers';
import type { CommandMap } from '@/mcp/helpers';

function addFactTool<R>(
  db: Database2.Database['Service'],
  args: globalThis.Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
  at: string,
) {
  return Effect.gen(function* () {
    const projectId = Helpers.reqString(args, 'projectId');
    if (!projectId) {
      return Helpers.toolErr('`projectId` is required to add a fact.');
    }
    const id = Helpers.optString(args, 'id') ?? SecureRandom.uuidV4Unsafe();
    const input = Helpers.definedFields({
      id,
      projectId,
      text: Helpers.optString(args, 'text'),
      tier: Helpers.optString(args, 'tier'),
      private: Helpers.optBool(args, 'private'),
      at,
    });
    const res = yield* Helpers.runCommand(commands, 'bank/add-fact', input, actor);
    if (!res.ok) {
      return Helpers.toolErr(res.reason, { code: res.code });
    }
    const bankAfter = yield* StudioBank.readStudioBank(db, actor.organizationId);
    const project = bankAfter.projects.find((item) => item.id === projectId) ?? null;
    const projectFacts = bankAfter.facts.filter((item) => item.projectId === projectId);
    return Helpers.toolOk({
      id,
      operation: 'add',
      syncId: res.syncId,
      fact: bankAfter.facts.find((item) => item.id === id) ?? null,
      coachWarnings: project ? Coach.projectChecks(project, projectFacts) : [],
    });
  });
}

function editFactTool<R>(
  db: Database2.Database['Service'],
  args: globalThis.Record<string, unknown>,
  factsBefore: ReadonlyArray<{ readonly id: string; readonly text: string }>,
  commands: CommandMap<R>,
  actor: Actor,
  at: string,
) {
  return Effect.gen(function* () {
    const id = Helpers.reqString(args, 'id');
    if (!id) {
      return Helpers.toolErr('`id` is required to edit a fact.');
    }
    const before = factsBefore.find((item) => item.id === id) ?? null;
    if (!before) {
      return Helpers.toolErr('Fact not found.', { id });
    }
    const input = Helpers.definedFields({
      id,
      text: Helpers.optString(args, 'text') ?? before.text,
      tier: Helpers.optString(args, 'tier'),
      at,
    });
    const res = yield* Helpers.runCommand(commands, 'bank/edit-fact', input, actor);
    if (!res.ok) {
      return Helpers.toolErr(res.reason, { code: res.code });
    }
    const bankAfter = yield* StudioBank.readStudioBank(db, actor.organizationId);
    const after = bankAfter.facts.find((item) => item.id === id) ?? null;
    const project = after
      ? (bankAfter.projects.find((item) => item.id === after.projectId) ?? null)
      : null;
    const projectFacts = project
      ? bankAfter.facts.filter((item) => item.projectId === project.id)
      : [];
    return Helpers.toolOk({
      id,
      operation: 'edit',
      syncId: res.syncId,
      changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
      fact: after,
      coachWarnings: project ? Coach.projectChecks(project, projectFacts) : [],
    });
  });
}

function handleManageFact<R>(
  args: globalThis.Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  return Effect.gen(function* () {
    const { organizationId } = actor;
    const db = yield* Database2.Database;
    const op = Helpers.reqString(args, 'operation');
    const at = yield* Helpers.nowIso;
    const bankBefore = yield* StudioBank.readStudioBank(db, organizationId);
    if (op === 'delete') {
      const id = Helpers.reqString(args, 'id');
      if (!id) {
        return Helpers.toolErr('`id` is required to delete a fact.');
      }
      const before = bankBefore.facts.find((item) => item.id === id) ?? null;
      if (!before) {
        return Helpers.toolOk({ deleted: false, id, note: 'Fact not found.' });
      }
      const res = yield* Helpers.runCommand(commands, 'bank/delete-fact', { id }, actor);
      return res.ok
        ? Helpers.toolOk({ deleted: true, id, syncId: res.syncId, before })
        : Helpers.toolErr(res.reason, { code: res.code });
    }
    if (op === 'add') {
      return yield* addFactTool(db, args, commands, actor, at);
    }
    if (op === 'edit') {
      return yield* editFactTool(db, args, bankBefore.facts, commands, actor, at);
    }
    return Helpers.toolErr('`operation` must be add, edit, or delete.');
  });
}

export function runBankTool<R>(
  name: string,
  args: globalThis.Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  const { organizationId } = actor;
  const handlers = {
    get_profile: () =>
      Effect.gen(function* () {
        const profile = yield* profileRecordOf(yield* Database2.Database, organizationId);
        return Helpers.toolOk({ profile });
      }),
    update_profile: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const before = yield* profileRecordOf(db, organizationId);
        const input = Helpers.definedFields({
          name: Helpers.optString(args, 'name'),
          headline: Helpers.optString(args, 'headline'),
          pitch: Helpers.optString(args, 'pitch'),
          howIWork: Helpers.optString(args, 'howIWork'),
          voice: Helpers.optString(args, 'voice'),
          email: Helpers.optString(args, 'email'),
          phone: Helpers.optString(args, 'phone'),
          place: Helpers.optString(args, 'place'),
          links: Helpers.rawField(args, 'links'),
          searchTitle: Helpers.optString(args, 'searchTitle'),
          searchDescription: Helpers.optString(args, 'searchDescription'),
          previewImage: Helpers.optString(args, 'previewImage'),
          showInSearch: Helpers.optBool(args, 'showInSearch'),
          at: yield* Helpers.nowIso,
        });
        const res = yield* Helpers.runCommand(commands, 'profile/edit', input, actor);
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const after = yield* profileRecordOf(db, organizationId);
        return Helpers.toolOk({
          syncId: res.syncId,
          changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
          profile: after,
        });
      }),
    get_bank: () =>
      Effect.gen(function* () {
        const bank = yield* StudioBank.readStudioBank(yield* Database2.Database, organizationId);
        const roleId = Helpers.optString(args, 'roleId');
        const includePrivate = Helpers.optBool(args, 'includePrivate') ?? true;
        const includeDismissedTech = Helpers.optBool(args, 'includeDismissedTech') ?? false;
        const roles = bank.roles.filter(
          (role) => (!roleId || role.id === roleId) && (includePrivate || !role.private),
        );
        const roleIds = new Set(roles.map((role) => role.id));
        const projects = bank.projects.filter(
          (project) =>
            (roleIds.has(project.roleId) ||
              (!roleId && (includePrivate || project.roleId === ''))) &&
            (includePrivate || !project.private),
        );
        const projectIds = new Set(projects.map((project) => project.id));
        const facts = bank.facts.filter(
          (fact) => projectIds.has(fact.projectId) && (includePrivate || !fact.private),
        );
        const technologies = bank.technologies.filter(
          (tech) =>
            projectIds.has(tech.projectId) && (includeDismissedTech || tech.status !== 'dismissed'),
        );
        const suggestions = bank.suggestions.filter((item) => projectIds.has(item.projectId));
        const education = bank.education.filter((item) => includePrivate || !item.private);
        const certifications = bank.certifications.filter(
          (item) => includePrivate || !item.private,
        );
        return Helpers.toolOk({
          roles,
          projects,
          facts,
          technologies,
          education,
          certifications,
          suggestions,
          coachWarnings: StudioBank.coachWarningsOf(roles, projects, facts),
        });
      }),
    manage_role: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const op = Helpers.reqString(args, 'operation');
        const at = yield* Helpers.nowIso;
        const bankBefore = yield* StudioBank.readStudioBank(db, organizationId);
        if (op === 'delete') {
          const id = Helpers.reqString(args, 'id');
          if (!id) {
            return Helpers.toolErr('`id` is required to delete a role.');
          }
          const before = bankBefore.roles.find((item) => item.id === id) ?? null;
          if (!before) {
            return Helpers.toolOk({ deleted: false, id, note: 'Role not found.' });
          }
          const projects = bankBefore.projects.filter((item) => item.roleId === id);
          const projectIds = new Set(projects.map((item) => item.id));
          const facts = bankBefore.facts.filter((item) => projectIds.has(item.projectId));
          const res = yield* Helpers.runCommand(commands, 'bank/delete-role', { id }, actor);
          return res.ok
            ? Helpers.toolOk({
                deleted: true,
                id,
                syncId: res.syncId,
                before,
                cascadedProjects: projects.length,
                cascadedFacts: facts.length,
              })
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
          return Helpers.toolErr('`id` is required to edit a role.');
        }
        const before = bankBefore.roles.find((item) => item.id === id) ?? null;
        const input = Helpers.definedFields({
          id,
          kind: Helpers.optString(args, 'kind'),
          employer: Helpers.optString(args, 'employer'),
          website: Helpers.optString(args, 'website'),
          title: Helpers.optString(args, 'title'),
          standardTitle: Helpers.optString(args, 'standardTitle'),
          location: Helpers.optString(args, 'location'),
          legalName: Helpers.optString(args, 'legalName'),
          resumeRole: Helpers.optString(args, 'resumeRole'),
          start: Helpers.optString(args, 'start'),
          end: Helpers.optString(args, 'end'),
          private: op === 'add' ? Helpers.optBool(args, 'private') : undefined,
          at,
        });
        const res = yield* Helpers.runCommand(
          commands,
          op === 'add' ? 'bank/add-role' : 'bank/edit-role',
          input,
          actor,
        );
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const bankAfter = yield* StudioBank.readStudioBank(db, organizationId);
        const after = bankAfter.roles.find((item) => item.id === id) ?? null;
        return Helpers.toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
          role: after,
          coachWarnings: after ? Coach.roleChecks(after, bankAfter.roles) : [],
        });
      }),
    manage_project: () =>
      Effect.gen(function* () {
        const db = yield* Database2.Database;
        const op = Helpers.reqString(args, 'operation');
        const at = yield* Helpers.nowIso;
        const bankBefore = yield* StudioBank.readStudioBank(db, organizationId);
        if (op === 'delete') {
          const id = Helpers.reqString(args, 'id');
          if (!id) {
            return Helpers.toolErr('`id` is required to delete a project.');
          }
          const before = bankBefore.projects.find((item) => item.id === id) ?? null;
          if (!before) {
            return Helpers.toolOk({ deleted: false, id, note: 'Project not found.' });
          }
          const facts = bankBefore.facts.filter((item) => item.projectId === id);
          const res = yield* Helpers.runCommand(commands, 'bank/delete-project', { id }, actor);
          return res.ok
            ? Helpers.toolOk({
                deleted: true,
                id,
                syncId: res.syncId,
                before,
                cascadedFacts: facts.length,
              })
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
          return Helpers.toolErr('`id` is required to edit a project.');
        }
        const before = bankBefore.projects.find((item) => item.id === id) ?? null;
        const input = Helpers.definedFields({
          id,
          roleId:
            op === 'add'
              ? (Helpers.optString(args, 'roleId') ?? '')
              : Helpers.optString(args, 'roleId'),
          name: Helpers.optString(args, 'name'),
          context: Helpers.optString(args, 'context'),
          action: Helpers.optString(args, 'action'),
          result: Helpers.optString(args, 'result'),
          learning: Helpers.optString(args, 'learning'),
          teamSize: Helpers.optString(args, 'teamSize'),
          partners: Helpers.optString(args, 'partners'),
          reach: Helpers.optString(args, 'reach'),
          active: op === 'edit' ? Helpers.optBool(args, 'active') : undefined,
          private: op === 'add' ? Helpers.optBool(args, 'private') : undefined,
          at,
        });
        const res = yield* Helpers.runCommand(
          commands,
          op === 'add' ? 'bank/add-project' : 'bank/edit-project',
          input,
          actor,
        );
        if (!res.ok) {
          return Helpers.toolErr(res.reason, { code: res.code });
        }
        const bankAfter = yield* StudioBank.readStudioBank(db, organizationId);
        const after = bankAfter.projects.find((item) => item.id === id) ?? null;
        const projectFacts = bankAfter.facts.filter((item) => item.projectId === id);
        return Helpers.toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: Helpers.changedFields(Helpers.recordOf(before), Helpers.recordOf(after)),
          project: after,
          coachWarnings: after ? Coach.projectChecks(after, projectFacts) : [],
        });
      }),
    manage_fact: () => handleManageFact(args, commands, actor),
  };
  const handler = Object.entries(handlers).find(([key]) => key === name)?.[1];
  if (handler) {
    return handler();
  }
  return runBankExtraTool(name, args, commands, actor);
}
