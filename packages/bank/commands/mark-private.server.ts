import { markPrivate } from '@repo/bank/contract/bank';
import {
  factChange,
  findFact,
  findProject,
  findRole,
  projectChange,
  roleChange,
  saveFact,
  saveProject,
  saveRole,
} from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

const missing = {
  role: 'This role is not in your bank.',
  project: 'This project is not in your bank.',
  fact: 'This fact is not in your bank.',
} as const;

/**
 * Sets the "Private" mark of one role, project or fact. The screen waits for
 * this answer, so the owner never reads a mark that the public page does not
 * follow yet. The mark of a role or a project hides what is under it too:
 * `publicBankOf` reads the marks of the parents, so a child keeps its own.
 */
export const markPrivateServer = serverChange(markPrivate, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const updatedAt = new Date(yield* Clock.currentTimeMillis);
      const mark = { private: input.private, updatedAt };
      if (input.record === 'role') {
        const role = yield* findRole(db, organizationId, input.id);
        return role
          ? [roleChange(yield* saveRole(db, { ...role, ...mark }))]
          : yield* refuse('not-found', missing.role);
      }
      if (input.record === 'project') {
        const project = yield* findProject(db, organizationId, input.id);
        return project
          ? [projectChange(yield* saveProject(db, { ...project, ...mark }))]
          : yield* refuse('not-found', missing.project);
      }
      const fact = yield* findFact(db, organizationId, input.id);
      return fact
        ? [factChange(yield* saveFact(db, { ...fact, ...mark }))]
        : yield* refuse('not-found', missing.fact);
    }),
});
