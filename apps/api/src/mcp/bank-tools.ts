import {
  projectCoachWarnings,
  readStudioBank,
  roleCoachWarnings,
} from '@repo/bank/service/studio-bank';
import type { Actor } from '@repo/identity/types/actor';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

import { runBankExtraTool } from '@/mcp/bank-extra-tools';
import {
  changedFields,
  definedFields,
  nowIso,
  optBool,
  optString,
  rawField,
  recordOf,
  reqString,
  runCommand,
  toolErr,
  toolOk,
} from '@/mcp/helpers';
import type { CommandMap } from '@/mcp/helpers';

function addFactTool<R>(
  db: Database['Service'],
  args: Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
  at: string,
) {
  return Effect.gen(function* () {
    const projectId = reqString(args, 'projectId');
    if (!projectId) {
      return toolErr('`projectId` is required to add a fact.');
    }
    const id = optString(args, 'id') ?? crypto.randomUUID();
    const input = definedFields({
      id,
      projectId,
      text: optString(args, 'text'),
      tier: optString(args, 'tier'),
      private: optBool(args, 'private'),
      at,
    });
    const res = yield* runCommand(commands, 'bank/add-fact', input, actor);
    if (!res.ok) {
      return toolErr(res.reason, { code: res.code });
    }
    const bankAfter = yield* readStudioBank(db, actor.organizationId);
    const project = bankAfter.projects.find((item) => item.id === projectId) ?? null;
    const projectFacts = bankAfter.facts.filter((item) => item.projectId === projectId);
    return toolOk({
      id,
      operation: 'add',
      syncId: res.syncId,
      fact: bankAfter.facts.find((item) => item.id === id) ?? null,
      coachWarnings: project ? projectCoachWarnings(project, projectFacts) : [],
    });
  });
}

function editFactTool<R>(
  db: Database['Service'],
  args: Record<string, unknown>,
  factsBefore: ReadonlyArray<{ readonly id: string; readonly text: string }>,
  commands: CommandMap<R>,
  actor: Actor,
  at: string,
) {
  return Effect.gen(function* () {
    const id = reqString(args, 'id');
    if (!id) {
      return toolErr('`id` is required to edit a fact.');
    }
    const before = factsBefore.find((item) => item.id === id) ?? null;
    if (!before) {
      return toolErr('Fact not found.', { id });
    }
    const input = definedFields({
      id,
      text: optString(args, 'text') ?? before.text,
      tier: optString(args, 'tier'),
      at,
    });
    const res = yield* runCommand(commands, 'bank/edit-fact', input, actor);
    if (!res.ok) {
      return toolErr(res.reason, { code: res.code });
    }
    const bankAfter = yield* readStudioBank(db, actor.organizationId);
    const after = bankAfter.facts.find((item) => item.id === id) ?? null;
    const project = after
      ? (bankAfter.projects.find((item) => item.id === after.projectId) ?? null)
      : null;
    const projectFacts = project
      ? bankAfter.facts.filter((item) => item.projectId === project.id)
      : [];
    return toolOk({
      id,
      operation: 'edit',
      syncId: res.syncId,
      changed: changedFields(recordOf(before), recordOf(after)),
      fact: after,
      coachWarnings: project ? projectCoachWarnings(project, projectFacts) : [],
    });
  });
}

function handleManageFact<R>(args: Record<string, unknown>, commands: CommandMap<R>, actor: Actor) {
  return Effect.gen(function* () {
    const { organizationId } = actor;
    const db = yield* Database;
    const op = reqString(args, 'operation');
    const at = yield* nowIso;
    const bankBefore = yield* readStudioBank(db, organizationId);
    if (op === 'delete') {
      const id = reqString(args, 'id');
      if (!id) {
        return toolErr('`id` is required to delete a fact.');
      }
      const before = bankBefore.facts.find((item) => item.id === id) ?? null;
      if (!before) {
        return toolOk({ deleted: false, id, note: 'Fact not found.' });
      }
      const res = yield* runCommand(commands, 'bank/delete-fact', { id }, actor);
      return res.ok
        ? toolOk({ deleted: true, id, syncId: res.syncId, before })
        : toolErr(res.reason, { code: res.code });
    }
    if (op === 'add') {
      return yield* addFactTool(db, args, commands, actor, at);
    }
    if (op === 'edit') {
      return yield* editFactTool(db, args, bankBefore.facts, commands, actor, at);
    }
    return toolErr('`operation` must be add, edit, or delete.');
  });
}

export function runBankTool<R>(
  name: string,
  args: Record<string, unknown>,
  commands: CommandMap<R>,
  actor: Actor,
) {
  const { organizationId } = actor;
  switch (name) {
    case 'get_profile': {
      return Effect.gen(function* () {
        const profile = yield* profileRecordOf(yield* Database, organizationId);
        return toolOk({ profile });
      });
    }
    case 'update_profile': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const before = yield* profileRecordOf(db, organizationId);
        const input = definedFields({
          name: optString(args, 'name'),
          headline: optString(args, 'headline'),
          pitch: optString(args, 'pitch'),
          howIWork: optString(args, 'howIWork'),
          voice: optString(args, 'voice'),
          email: optString(args, 'email'),
          phone: optString(args, 'phone'),
          place: optString(args, 'place'),
          links: rawField(args, 'links'),
          searchTitle: optString(args, 'searchTitle'),
          searchDescription: optString(args, 'searchDescription'),
          previewImage: optString(args, 'previewImage'),
          showInSearch: optBool(args, 'showInSearch'),
          at: yield* nowIso,
        });
        const res = yield* runCommand(commands, 'profile/edit', input, actor);
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const after = yield* profileRecordOf(db, organizationId);
        return toolOk({
          syncId: res.syncId,
          changed: changedFields(recordOf(before), recordOf(after)),
          profile: after,
        });
      });
    }
    case 'get_bank': {
      return Effect.gen(function* () {
        const bank = yield* readStudioBank(yield* Database, organizationId);
        const roleId = optString(args, 'roleId');
        const includePrivate = optBool(args, 'includePrivate') ?? true;
        const includeDismissedTech = optBool(args, 'includeDismissedTech') ?? false;
        const roles = bank.roles.filter(
          (role) => (!roleId || role.id === roleId) && (includePrivate || !role.private),
        );
        const roleIds = new Set(roles.map((role) => role.id));
        const projects = bank.projects.filter(
          (project) =>
            (!roleId || roleIds.has(project.roleId)) && (includePrivate || !project.private),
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
        return toolOk({
          roles,
          projects,
          facts,
          technologies,
          education,
          certifications,
          suggestions,
          coachWarnings: bank.coachWarnings,
        });
      });
    }
    case 'manage_role': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const op = reqString(args, 'operation');
        const at = yield* nowIso;
        const bankBefore = yield* readStudioBank(db, organizationId);
        if (op === 'delete') {
          const id = reqString(args, 'id');
          if (!id) {
            return toolErr('`id` is required to delete a role.');
          }
          const before = bankBefore.roles.find((item) => item.id === id) ?? null;
          if (!before) {
            return toolOk({ deleted: false, id, note: 'Role not found.' });
          }
          const projects = bankBefore.projects.filter((item) => item.roleId === id);
          const projectIds = new Set(projects.map((item) => item.id));
          const facts = bankBefore.facts.filter((item) => projectIds.has(item.projectId));
          const res = yield* runCommand(commands, 'bank/delete-role', { id }, actor);
          return res.ok
            ? toolOk({
                deleted: true,
                id,
                syncId: res.syncId,
                before,
                cascadedProjects: projects.length,
                cascadedFacts: facts.length,
              })
            : toolErr(res.reason, { code: res.code });
        }
        if (op !== 'add' && op !== 'edit') {
          return toolErr('`operation` must be add, edit, or delete.');
        }
        const id =
          op === 'add' ? (optString(args, 'id') ?? crypto.randomUUID()) : reqString(args, 'id');
        if (!id) {
          return toolErr('`id` is required to edit a role.');
        }
        const before = bankBefore.roles.find((item) => item.id === id) ?? null;
        const input = definedFields({
          id,
          kind: optString(args, 'kind'),
          employer: optString(args, 'employer'),
          website: optString(args, 'website'),
          title: optString(args, 'title'),
          standardTitle: optString(args, 'standardTitle'),
          location: optString(args, 'location'),
          legalName: optString(args, 'legalName'),
          resumeRole: optString(args, 'resumeRole'),
          start: optString(args, 'start'),
          end: optString(args, 'end'),
          private: op === 'add' ? optBool(args, 'private') : undefined,
          at,
        });
        const res = yield* runCommand(
          commands,
          op === 'add' ? 'bank/add-role' : 'bank/edit-role',
          input,
          actor,
        );
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const bankAfter = yield* readStudioBank(db, organizationId);
        const after = bankAfter.roles.find((item) => item.id === id) ?? null;
        return toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: changedFields(recordOf(before), recordOf(after)),
          role: after,
          coachWarnings: after ? roleCoachWarnings(after, bankAfter.roles) : [],
        });
      });
    }
    case 'manage_project': {
      return Effect.gen(function* () {
        const db = yield* Database;
        const op = reqString(args, 'operation');
        const at = yield* nowIso;
        const bankBefore = yield* readStudioBank(db, organizationId);
        if (op === 'delete') {
          const id = reqString(args, 'id');
          if (!id) {
            return toolErr('`id` is required to delete a project.');
          }
          const before = bankBefore.projects.find((item) => item.id === id) ?? null;
          if (!before) {
            return toolOk({ deleted: false, id, note: 'Project not found.' });
          }
          const facts = bankBefore.facts.filter((item) => item.projectId === id);
          const res = yield* runCommand(commands, 'bank/delete-project', { id }, actor);
          return res.ok
            ? toolOk({ deleted: true, id, syncId: res.syncId, before, cascadedFacts: facts.length })
            : toolErr(res.reason, { code: res.code });
        }
        if (op !== 'add' && op !== 'edit') {
          return toolErr('`operation` must be add, edit, or delete.');
        }
        const id =
          op === 'add' ? (optString(args, 'id') ?? crypto.randomUUID()) : reqString(args, 'id');
        if (!id) {
          return toolErr('`id` is required to edit a project.');
        }
        const before = bankBefore.projects.find((item) => item.id === id) ?? null;
        const input = definedFields({
          id,
          roleId: op === 'add' ? (optString(args, 'roleId') ?? '') : optString(args, 'roleId'),
          name: optString(args, 'name'),
          context: optString(args, 'context'),
          action: optString(args, 'action'),
          result: optString(args, 'result'),
          learning: optString(args, 'learning'),
          teamSize: optString(args, 'teamSize'),
          partners: optString(args, 'partners'),
          reach: optString(args, 'reach'),
          active: op === 'edit' ? optBool(args, 'active') : undefined,
          private: op === 'add' ? optBool(args, 'private') : undefined,
          at,
        });
        const res = yield* runCommand(
          commands,
          op === 'add' ? 'bank/add-project' : 'bank/edit-project',
          input,
          actor,
        );
        if (!res.ok) {
          return toolErr(res.reason, { code: res.code });
        }
        const bankAfter = yield* readStudioBank(db, organizationId);
        const after = bankAfter.projects.find((item) => item.id === id) ?? null;
        const projectFacts = bankAfter.facts.filter((item) => item.projectId === id);
        return toolOk({
          id,
          operation: op,
          syncId: res.syncId,
          changed: changedFields(recordOf(before), recordOf(after)),
          project: after,
          coachWarnings: after ? projectCoachWarnings(after, projectFacts) : [],
        });
      });
    }
    case 'manage_fact': {
      return handleManageFact(args, commands, actor);
    }
    default: {
      return runBankExtraTool(name, args, commands, actor);
    }
  }
}
