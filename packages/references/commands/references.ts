import * as Contract from '@repo/references/contract/references';
import * as Command from '@repo/sync/contract/command';

/**
 * Local changes for owner-managed work references. Kept in one module so
 * client first-screen module counts stay minimal.
 */

export const addReferenceLocal = Command.localChange(Contract.addReference, (draft, input) => {
  draft.put(Contract.referenceRecord, {
    id: input.id,
    name: input.name,
    title: input.title,
    employer: input.employer,
    email: input.email,
    sortOrder: input.sortOrder ?? 0,
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editReferenceLocal = Command.localChange(Contract.editReference, (draft, input) => {
  const current = draft.get(Contract.referenceRecord, input.id);
  if (!current) {
    return;
  }
  draft.put(Contract.referenceRecord, {
    ...current,
    name: input.name ?? current.name,
    title: input.title ?? current.title,
    employer: input.employer ?? current.employer,
    email: input.email ?? current.email,
    sortOrder: input.sortOrder ?? current.sortOrder,
    updatedAt: input.at,
  });
});

export const removeReferenceLocal = Command.localChange(
  Contract.removeReference,
  (draft, input) => {
    draft.remove(Contract.referenceRecord, input.id);
  },
);
