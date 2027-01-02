import * as Data from '@/src/proposals/resume-workbench-data';
import * as M from '@/src/proposals/resume-workbench-model';
import type * as S from '@/src/proposals/resume-workbench-schema';

type Model = S.Model;

export function moveBulletModel(
  model: Model,
  roleId: string,
  bulletId: string,
  delta: number,
): Partial<Model> {
  const role = M.visibleRolesOf(model).find((r) => r.id === roleId);
  const list = role ? role.bullets.map((b) => b.id) : [];
  const at = list.indexOf(bulletId);
  const target = at + delta;
  if (at !== -1 && target >= 0 && target < list.length) {
    const cur = list[at];
    const other = list[target];
    if (cur !== undefined && other !== undefined) {
      list[at] = other;
      list[target] = cur;
    }
  }
  const nextIndex = list.indexOf(bulletId);
  const atBoundary = (delta < 0 && nextIndex <= 0) || (delta > 0 && nextIndex >= list.length - 1);
  let nextFocus = `move-down-${bulletId}`;
  if (atBoundary) {
    nextFocus = `editor-${bulletId}`;
  } else if (delta < 0) {
    nextFocus = `move-up-${bulletId}`;
  }
  return {
    bulletOrderByRole: { ...model.bulletOrderByRole, [roleId]: list },
    focusTarget: nextFocus,
    focusSeq: model.focusSeq + 1,
    ...M.invalidateRegenIfActive(model, delta < 0 ? 'Moved bullet up.' : 'Moved bullet down.'),
  };
}

export function addFactBulletModel(model: Model, roleId: string, factId: string): Partial<Model> {
  const addedId = `added-${factId}`;
  const existingOrder = model.bulletOrderByRole[roleId] ?? [];
  const nextAddedFactIds = model.addedFactIds.includes(factId)
    ? model.addedFactIds
    : [...model.addedFactIds, factId];
  const nextRemoved = model.removedBulletIds.filter((id) => id !== addedId);
  const nextOrder = [...existingOrder.filter((id) => id !== addedId), addedId];
  let nextFocus = `trigger-${addedId}`;
  if (model.phoneSheetRoleId !== '') {
    const projected = M.visibleRolesOf({
      ...model,
      addedFactIds: nextAddedFactIds,
      removedBulletIds: nextRemoved,
      bulletOrderByRole: { ...model.bulletOrderByRole, [roleId]: nextOrder },
    });
    const firstRemaining = projected.find((r) => r.id === roleId)?.unusedFacts[0];
    nextFocus =
      firstRemaining === undefined
        ? `shelf-role-switcher-${roleId}`
        : `insert-fact-${firstRemaining.id}`;
  }
  const drop = new Set([addedId]);
  return {
    addedFactIds: nextAddedFactIds,
    removedBulletIds: nextRemoved,
    bulletOrderByRole: { ...model.bulletOrderByRole, [roleId]: nextOrder },
    committedById: M.cleanKeys(model.committedById, drop),
    draftById: M.cleanKeys(model.draftById, drop),
    stagedSwapByBulletId: M.cleanKeys(model.stagedSwapByBulletId, drop),
    refusalById: M.cleanKeys(model.refusalById, drop),
    focusTarget: nextFocus,
    focusSeq: model.focusSeq + 1,
    ...M.invalidateRegenIfActive(
      model,
      'Demo preview: inserted grounded bullet from your knowledge bank.',
    ),
  };
}

export function replaceWithFactModel(
  model: Model,
  roleId: string,
  bulletId: string,
  factId: string,
): Partial<Model> {
  const rawRole = Data.initialRoles.find((r) => r.id === roleId);
  const candidate = rawRole
    ? M.allCandidatesOfRawRole(rawRole).find((f) => f.id === factId)
    : undefined;
  if (!candidate) {
    return {};
  }
  const drop = new Set([bulletId]);
  return {
    draftById: { ...model.draftById, [bulletId]: candidate.draftedBullet },
    stagedSwapByBulletId: { ...model.stagedSwapByBulletId, [bulletId]: factId },
    refusalById: M.cleanKeys(model.refusalById, drop),
    confirmOverwriteItemId: '',
    confirmOverwriteFactId: '',
    phoneSheetRoleId: '',
    selectedItemId: bulletId,
    focusTarget: `editor-${bulletId}`,
    focusSeq: model.focusSeq + 1,
    statusReceipt: `Demo preview: staged Fact ${candidate.factNumber} in draft editor. Choose Save bullet to confirm replacement.`,
  };
}

function emptyRoleFocusTarget(frameKey: string, roleId: string): string {
  if (frameKey.startsWith('a-')) {
    return `add-bank-${roleId}`;
  }
  if (frameKey === 'b-desktop') {
    return `role-heading-${roleId}`;
  }
  if (frameKey.startsWith('b-')) {
    return `sheet-trigger-${roleId}`;
  }
  return `prio-picker-${roleId}`;
}

export function confirmRemoveBulletModel(model: Model, bulletId: string): Partial<Model> {
  const roles = M.visibleRolesOf(model);
  const ownerRole = roles.find((r) => r.bullets.some((b) => b.id === bulletId));
  const removedIndex = ownerRole ? ownerRole.bullets.findIndex((b) => b.id === bulletId) : -1;
  const removedBullet = removedIndex >= 0 ? ownerRole?.bullets[removedIndex] : undefined;
  const remaining = ownerRole ? ownerRole.bullets.filter((b) => b.id !== bulletId) : [];
  const neighborBullet =
    remaining.length > 0
      ? remaining[Math.min(Math.max(0, removedIndex), remaining.length - 1)]
      : undefined;
  let nextFocus = `trigger-${Data.summaryItemId}`;
  if (neighborBullet !== undefined) {
    nextFocus = `trigger-${neighborBullet.id}`;
  } else if (ownerRole !== undefined) {
    nextFocus = emptyRoleFocusTarget(model.frameKey, ownerRole.id);
  }
  const strippedFactId = bulletId.startsWith('added-') ? bulletId.slice('added-'.length) : '';
  const addedAlias = removedBullet === undefined ? '' : `added-${removedBullet.factId}`;
  const drop = new Set([bulletId, addedAlias].filter((k) => k !== ''));
  return {
    addedFactIds: strippedFactId
      ? model.addedFactIds.filter((id) => id !== strippedFactId)
      : model.addedFactIds,
    removedBulletIds: strippedFactId
      ? model.removedBulletIds
      : [...model.removedBulletIds, bulletId],
    committedById: M.cleanKeys(model.committedById, drop),
    draftById: M.cleanKeys(model.draftById, drop),
    stagedSwapByBulletId: M.cleanKeys(model.stagedSwapByBulletId, drop),
    refusalById: M.cleanKeys(model.refusalById, drop),
    selectedItemId: '',
    confirmRemoveId: '',
    confirmOverwriteItemId: '',
    confirmOverwriteFactId: '',
    focusTarget: nextFocus,
    focusSeq: model.focusSeq + 1,
    ...M.invalidateRegenIfActive(
      model,
      'Removed bullet from resume. Its fact returned to unused bank facts.',
    ),
  };
}
