import { agentStatsProjectId } from '@repo/bank/contract/agent-stats';
import { addProject } from '@repo/bank/contract/bank';
import { queueTechnologies } from '@repo/bank/jobs/find-technologies';
import { findRole, projectChange, projectToRow, saveProject } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes a new project in a role of the actor's organization, or in no
 * role when `roleId` is ''. A role that does not exist is refused. A project
 * with text asks for a search of its technologies.
 */
export const addProjectServer = serverChange(addProject, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      if (input.id === agentStatsProjectId) {
        return yield* refuse('invalid-value', 'This ID belongs to your agent stats.');
      }
      if (input.roleId !== '' && !(yield* findRole(db, actor.organizationId, input.roleId))) {
        return yield* refuse('not-found', 'The role of this project is not in your bank.');
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const project = {
        id: input.id,
        roleId: input.roleId,
        name: input.name ?? '',
        context: input.context ?? '',
        action: input.action ?? '',
        result: input.result ?? '',
        learning: input.learning ?? '',
        teamSize: input.teamSize ?? '',
        partners: input.partners ?? '',
        reach: input.reach ?? '',
        active: false,
        private: input.private ?? false,
        createdAt: now,
        updatedAt: now,
      };
      const saved = yield* saveProject(db, projectToRow(project, actor.organizationId));
      if (
        [project.name, project.context, project.action, project.result, project.learning].some(
          (part) => part.trim() !== '',
        )
      ) {
        yield* queueTechnologies(db, actor.organizationId, project.id);
      }
      return [projectChange(saved)];
    }),
});
