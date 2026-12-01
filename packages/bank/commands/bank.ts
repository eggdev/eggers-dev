import {
  addFact,
  addProject,
  addRole,
  deleteFact,
  deleteProject,
  deleteRole,
  editFact,
  editProject,
  editRole,
  factRecord,
  projectRecord,
  roleRecord,
} from '@repo/bank/contract/bank';
import { localChange } from '@repo/sync/contract/command';

/*
 * The local changes of the bank: what each command shows at once. They live
 * in one module, because each module of a local change loads before the
 * first paint of every page. The server half of each command is in its own
 * `<name>.server.ts`.
 *
 * A delete removes only the record it names. The draft cannot list the
 * children of a record, so a project of a deleted role stays in the pool
 * until the server deletes it a moment later. `bankTree` leaves such a
 * project out, so the screen never shows it.
 *
 * A website shows as the input names it. The role screen sends the origin
 * that the server stores, and the server's answer replaces any other text.
 * `websiteOf` stays out of this module, which loads before each first paint.
 */

export const addRoleLocal = localChange(addRole, (draft, input) => {
  draft.put(roleRecord, {
    id: input.id,
    employer: input.employer ?? '',
    website: input.website ?? '',
    title: input.title ?? '',
    start: input.start ?? '',
    end: input.end ?? '',
    private: false,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editRoleLocal = localChange(editRole, (draft, input) => {
  const current = draft.get(roleRecord, input.id);
  if (current) {
    draft.put(roleRecord, {
      ...current,
      employer: input.employer ?? current.employer,
      website: input.website ?? current.website ?? '',
      title: input.title ?? current.title,
      start: input.start ?? current.start,
      end: input.end ?? current.end,
      updatedAt: input.at,
    });
  }
});

export const deleteRoleLocal = localChange(deleteRole, (draft, input) => {
  draft.remove(roleRecord, input.id);
});

export const addProjectLocal = localChange(addProject, (draft, input) => {
  draft.put(projectRecord, {
    id: input.id,
    roleId: input.roleId,
    name: input.name ?? '',
    context: input.context ?? '',
    action: input.action ?? '',
    result: input.result ?? '',
    learning: input.learning ?? '',
    private: false,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editProjectLocal = localChange(editProject, (draft, input) => {
  const current = draft.get(projectRecord, input.id);
  if (current) {
    draft.put(projectRecord, {
      ...current,
      roleId: input.roleId ?? current.roleId,
      name: input.name ?? current.name,
      context: input.context ?? current.context,
      action: input.action ?? current.action,
      result: input.result ?? current.result,
      learning: input.learning ?? current.learning,
      updatedAt: input.at,
    });
  }
});

export const deleteProjectLocal = localChange(deleteProject, (draft, input) => {
  draft.remove(projectRecord, input.id);
});

export const addFactLocal = localChange(addFact, (draft, input) => {
  draft.put(factRecord, {
    id: input.id,
    projectId: input.projectId,
    text: input.text ?? '',
    private: false,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editFactLocal = localChange(editFact, (draft, input) => {
  const current = draft.get(factRecord, input.id);
  if (current) {
    draft.put(factRecord, { ...current, text: input.text, updatedAt: input.at });
  }
});

export const deleteFactLocal = localChange(deleteFact, (draft, input) => {
  draft.remove(factRecord, input.id);
});
