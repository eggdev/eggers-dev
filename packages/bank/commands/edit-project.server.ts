import { editProject } from '@repo/bank/contract/bank';
import { queueTechnologies } from '@repo/bank/jobs/find-technologies';
import {
  findProject,
  findRole,
  projectChange,
  projectToRecord,
  projectToRow,
  saveProject,
} from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** The fields of a project whose words the search of technologies reads. */
const textParts = ['name', 'context', 'action', 'result', 'learning'] as const;

/**
 * Writes the fields of a project that the input names. A move to a role
 * that does not exist is refused. A change to its words asks for a search
 * of its technologies.
 */
export const editProjectServer = serverChange(editProject, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const stored = yield* findProject(db, actor.organizationId, input.id);
      if (!stored) {
        return yield* refuse('not-found', 'This project is not in your bank.');
      }
      const roleId = input.roleId ?? stored.roleId;
      const moved = roleId !== stored.roleId && roleId !== '';
      if (moved && !(yield* findRole(db, actor.organizationId, roleId))) {
        return yield* refuse('not-found', 'That role is not in your bank.');
      }
      const current = projectToRecord(stored);
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const next = {
        ...current,
        roleId,
        name: input.name ?? current.name,
        context: input.context ?? current.context,
        action: input.action ?? current.action,
        result: input.result ?? current.result,
        learning: input.learning ?? current.learning,
        teamSize: input.teamSize ?? current.teamSize ?? '',
        partners: input.partners ?? current.partners ?? '',
        reach: input.reach ?? current.reach ?? '',
        active: input.active ?? current.active ?? false,
        updatedAt: now,
      };
      const saved = yield* saveProject(db, projectToRow(next, actor.organizationId));
      if (textParts.some((part) => next[part] !== current[part])) {
        yield* queueTechnologies(db, actor.organizationId, next.id);
      }
      return [projectChange(saved)];
    }),
});
