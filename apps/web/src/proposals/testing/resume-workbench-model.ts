import * as Data from '@/src/proposals/testing/resume-workbench-data';
import { validateDraftAgainstSource } from '@/src/proposals/testing/resume-workbench-grounding';
import * as S from '@/src/proposals/testing/resume-workbench-schema';

type Model = S.Model;
type StringMap = Readonly<globalThis.Record<string, string>>;

export const clearOverwriteConfirm = {
  confirmOverwriteItemId: '',
  confirmOverwriteFactId: '',
};

export const clearAllConfirms = {
  confirmRemoveId: '',
  ...clearOverwriteConfirm,
};

export function focusPatch(model: Model, focusTarget: string) {
  return { focusTarget, focusSeq: model.focusSeq + 1 };
}

function cleanKeys(rec: StringMap, drop: ReadonlySet<string>): globalThis.Record<string, string> {
  return Object.fromEntries(Object.entries(rec).filter(([k]) => !drop.has(k)));
}

function omitKey(rec: StringMap, key: string): globalThis.Record<string, string> {
  return cleanKeys(rec, new Set([key]));
}

function dropDraftRecords(model: Model, drop: ReadonlySet<string>) {
  return {
    draftById: cleanKeys(model.draftById, drop),
    stagedSwapByBulletId: cleanKeys(model.stagedSwapByBulletId, drop),
    refusalById: cleanKeys(model.refusalById, drop),
  };
}

export function dropItemRecords(model: Model, drop: ReadonlySet<string>) {
  return {
    committedById: cleanKeys(model.committedById, drop),
    ...dropDraftRecords(model, drop),
  };
}

export function dropBulletFromLists(model: Model, bulletId: string) {
  const addedFactId = bulletId.startsWith('added-') ? bulletId.slice('added-'.length) : '';
  return {
    addedFactIds: addedFactId
      ? model.addedFactIds.filter((id) => id !== addedFactId)
      : model.addedFactIds,
    removedBulletIds: addedFactId ? model.removedBulletIds : [...model.removedBulletIds, bulletId],
  };
}

export function stageDraftFields(model: Model, itemId: string, text: string): Partial<Model> {
  return {
    draftById: { ...model.draftById, [itemId]: text },
    refusalById: omitKey(model.refusalById, itemId),
    ...clearOverwriteConfirm,
  };
}

function candidateFromBullet(bullet: Data.SampleBullet): Data.BankFactCandidate {
  return {
    id: bullet.factId,
    roleId: bullet.roleId,
    factNumber: bullet.factNumber,
    projectId: bullet.projectId,
    projectTitle: bullet.projectTitle,
    text: bullet.factText,
    draftedBullet: bullet.text,
  };
}

function bulletFromCandidate(fact: Data.BankFactCandidate): Data.SampleBullet {
  return {
    id: `added-${fact.id}`,
    roleId: fact.roleId,
    legacyLabel: 'Result',
    text: fact.draftedBullet,
    rewriteText: fact.text,
    factId: fact.id,
    factNumber: fact.factNumber,
    factText: fact.text,
    projectId: fact.projectId,
    projectTitle: fact.projectTitle,
  };
}

function allCandidatesOfRawRole(role: Data.SampleRole): ReadonlyArray<Data.BankFactCandidate> {
  return [...role.unusedFacts, ...role.bullets.map(candidateFromBullet)];
}

export function findCandidate(roleId: string, factId: string): Data.BankFactCandidate | undefined {
  const rawRole = Data.initialRoles.find((r) => r.id === roleId);
  return rawRole ? allCandidatesOfRawRole(rawRole).find((f) => f.id === factId) : undefined;
}

export function stagedCandidateOf(
  model: Model,
  roleId: string,
  bulletId: string,
): Data.BankFactCandidate | undefined {
  const stagedFactId = model.stagedSwapByBulletId[bulletId];
  return stagedFactId === undefined ? undefined : findCandidate(roleId, stagedFactId);
}

export function visibleRolesOf(model: Model): ReadonlyArray<Data.SampleRole> {
  const added = new Set(model.addedFactIds);
  const removed = new Set(model.removedBulletIds);
  return Data.orderRolesForResume(
    Data.initialRoles.map((role) => {
      const allCandidates = allCandidatesOfRawRole(role);
      const pool = new Map<string, Data.SampleBullet>();
      for (const bullet of [
        ...role.bullets,
        ...allCandidates.filter((fact) => added.has(fact.id)).map(bulletFromCandidate),
      ]) {
        if (!removed.has(bullet.id)) {
          pool.set(bullet.id, bullet);
        }
      }
      const ordered: Data.SampleBullet[] = [];
      for (const id of model.bulletOrderByRole[role.id] ?? []) {
        const found = pool.get(id);
        if (found) {
          ordered.push(found);
          pool.delete(id);
        }
      }
      ordered.push(...pool.values());
      const activeFactIds = new Set(ordered.map((b) => b.factId));
      return {
        ...role,
        priority: model.priorities[role.id] ?? role.priority,
        bullets: ordered,
        unusedFacts: allCandidates.filter((f) => !activeFactIds.has(f.id)),
      };
    }),
  );
}

export function ownerRoleOf(model: Model, bulletId: string): Data.SampleRole | undefined {
  return visibleRolesOf(model).find((r) => r.bullets.some((b) => b.id === bulletId));
}

export function invalidateRegenIfActive(
  model: Model,
  baseReceipt: string,
): Pick<Model, 'regenPhase' | 'regenSnapshot' | 'statusReceipt'> {
  const suffix =
    model.regenPhase === 'idle'
      ? ''
      : ' Cleared the previous regeneration preview because resume lines changed.';
  return { regenPhase: 'idle', regenSnapshot: [], statusReceipt: `${baseReceipt}${suffix}` };
}

export function buildRegenSnapshot(model: Model): Model['regenSnapshot'] {
  return visibleRolesOf(model)
    .filter((r) => r.priority !== 'omit')
    .map((r) => ({
      roleId: r.id,
      employer: r.employer,
      title: r.title,
      bullets: r.bullets.map((b) => ({ id: b.id, text: b.rewriteText })),
    }));
}

export function setPriorityModel(
  model: Model,
  roleId: string,
  priority: Data.RolePriority,
  fromDesktopShelf = false,
): Partial<Model> {
  const initial = Data.initialRoles.find((r) => r.id === roleId)?.priority ?? 'primary';
  const current = model.priorities[roleId] ?? initial;
  const remembered = priority === 'omit' ? current : priority;
  const lastNonOmitPriorities =
    remembered === 'omit'
      ? model.lastNonOmitPriorities
      : { ...model.lastNonOmitPriorities, [roleId]: remembered };
  const closingPhoneSheet = priority === 'omit' && model.phoneSheetRoleId === roleId;
  const roleDisappears =
    priority === 'omit' &&
    !fromDesktopShelf &&
    (model.phoneSheetRoleId === '' || closingPhoneSheet);
  const focusTarget = roleDisappears ? 'omitted-toggle' : `prio-picker-${roleId}`;
  return {
    priorities: { ...model.priorities, [roleId]: priority },
    lastNonOmitPriorities,
    omittedOpen: priority === 'omit' ? true : model.omittedOpen,
    phoneSheetRoleId: closingPhoneSheet ? '' : model.phoneSheetRoleId,
    ...(fromDesktopShelf ? {} : focusPatch(model, focusTarget)),
    ...invalidateRegenIfActive(
      model,
      `Updated role priority to ${Data.priorityBadgeLabel[priority]}.`,
    ),
  };
}

export function restoreRoleModel(model: Model, roleId: string): Partial<Model> {
  const restored = S.restorePriorityFor(model, roleId);
  return {
    priorities: { ...model.priorities, [roleId]: restored },
    activeRoleId: model.activeRoleId === '' ? '' : roleId,
    ...focusPatch(model, `restored-role-${roleId}`),
    ...invalidateRegenIfActive(model, `Restored role to ${Data.priorityBadgeLabel[restored]}.`),
  };
}

export function stageRewriteModel(
  model: Model,
  itemId: string,
  rewriteText: string,
): Partial<Model> {
  return {
    ...stageDraftFields(model, itemId, rewriteText),
    ...focusPatch(model, `editor-${itemId}`),
    statusReceipt:
      'Demo preview: drafted rewrite from cited source. Review and choose Save to confirm.',
  };
}

function sourceCheckForItem(model: Model, itemId: string) {
  if (itemId === Data.summaryItemId) {
    return {
      corpus: [
        Data.sampleHeader.summary,
        Data.sampleHeader.summaryRewrite,
        Data.sampleHeader.summarySource.excerpt,
      ].join('. '),
      sourceName: 'your profile timeline',
      sourceExcerpt: Data.sampleHeader.summarySource.excerpt,
      itemKind: 'summary' as const,
    };
  }
  const role = ownerRoleOf(model, itemId);
  const bullet = role?.bullets.find((b) => b.id === itemId);
  if (!bullet || !role) {
    return null;
  }
  const staged = stagedCandidateOf(model, role.id, itemId);
  const factNumber = staged ? staged.factNumber : bullet.factNumber;
  const sourceExcerpt = staged ? staged.text : bullet.factText;
  const parts = staged
    ? [staged.projectTitle, staged.text, staged.draftedBullet]
    : [bullet.projectTitle, bullet.factText, bullet.text, bullet.rewriteText];
  return {
    corpus: [`${role.employer} (${role.dates})`, role.title, ...parts].join('. '),
    sourceName: `Fact ${factNumber}`,
    sourceExcerpt,
    itemKind: 'bullet' as const,
  };
}

function refusalPatch(
  model: Model,
  itemId: string,
  nextText: string,
  message: string,
): Partial<Model> {
  return {
    draftById: { ...model.draftById, [itemId]: nextText },
    refusalById: { ...model.refusalById, [itemId]: message },
    selectedItemId: itemId,
    ...clearOverwriteConfirm,
    ...focusPatch(model, `editor-${itemId}`),
    statusReceipt: '',
  };
}

function commitSavedPatch(model: Model, targetId: string, subject: string): Partial<Model> {
  return {
    selectedItemId: '',
    ...clearOverwriteConfirm,
    ...focusPatch(model, `trigger-${targetId}`),
    ...invalidateRegenIfActive(
      model,
      `Demo preview: saved ${subject} (simulated local source check; live Studio runs grounding and Pangram 4.2 gates).`,
    ),
  };
}

export function commitDraftModel(
  model: Model,
  itemId: string,
  fallbackText: string,
  label: string,
  syncOffline = false,
): Partial<Model> {
  const nextText = S.draftTextOf(model, itemId, fallbackText);
  const sourceCheck = sourceCheckForItem(model, itemId);
  if (sourceCheck !== null) {
    const refusal = validateDraftAgainstSource(
      nextText,
      sourceCheck.corpus,
      sourceCheck.sourceName,
      sourceCheck.sourceExcerpt,
      sourceCheck.itemKind,
    );
    if (refusal !== null) {
      return refusalPatch(model, itemId, nextText, refusal);
    }
  }
  if (syncOffline) {
    return {
      ...stageDraftFields(model, itemId, nextText),
      selectedItemId: '',
      ...focusPatch(model, `trigger-${itemId}`),
      statusReceipt: `Saved ${label} in draft. Last confirmed wording stays public until you reconnect and save.`,
    };
  }
  const stagedFactId = model.stagedSwapByBulletId[itemId];
  if (stagedFactId !== undefined) {
    const ownerRole = ownerRoleOf(model, itemId);
    const staged = ownerRole ? stagedCandidateOf(model, ownerRole.id, itemId) : undefined;
    const usedElsewhere =
      ownerRole?.bullets.some((b) => b.id !== itemId && b.factId === stagedFactId) ?? false;
    if (usedElsewhere) {
      return refusalPatch(
        model,
        itemId,
        nextText,
        `Fact ${staged?.factNumber ?? ''} is already confirmed on another bullet in this role. Discard this staged swap or choose a different unused bank fact so neither confirmed bullet is overwritten.`,
      );
    }
    const addedId = `added-${stagedFactId}`;
    const lists = dropBulletFromLists(model, itemId);
    const cleared = dropItemRecords(model, new Set([itemId, addedId]));
    const nextOrder = ownerRole
      ? ownerRole.bullets.map((b) => (b.id === itemId ? addedId : b.id))
      : [];
    return {
      ...lists,
      addedFactIds: [...lists.addedFactIds.filter((id) => id !== stagedFactId), stagedFactId],
      bulletOrderByRole: ownerRole
        ? { ...model.bulletOrderByRole, [ownerRole.id]: nextOrder }
        : model.bulletOrderByRole,
      ...cleared,
      committedById: { ...cleared.committedById, [addedId]: nextText },
      ...commitSavedPatch(model, addedId, `Fact ${staged?.factNumber ?? ''} bullet`),
    };
  }
  return {
    committedById: { ...model.committedById, [itemId]: nextText },
    draftById: omitKey(model.draftById, itemId),
    refusalById: omitKey(model.refusalById, itemId),
    ...commitSavedPatch(model, itemId, label),
  };
}

export function discardDraftModel(model: Model, itemId: string): Partial<Model> {
  return {
    ...dropDraftRecords(model, new Set([itemId])),
    ...clearOverwriteConfirm,
    ...focusPatch(model, `editor-${itemId}`),
    statusReceipt: 'Discarded unsaved draft and kept confirmed wording.',
  };
}

export function applyVerifiedRegenModel(model: Model): Partial<Model> {
  const nextCommitted: globalThis.Record<string, string> = {
    ...model.committedById,
    [Data.summaryItemId]: Data.sampleHeader.summaryRewrite,
  };
  for (const snapRole of model.regenSnapshot) {
    for (const bullet of snapRole.bullets) {
      nextCommitted[bullet.id] = bullet.text;
    }
  }
  const draftNote =
    S.hasAnyStoredDraft(model) || S.hasAnyStagedSwap(model) ? 'unsaved drafts preserved; ' : '';
  return {
    regenPhase: 'idle',
    regenSnapshot: [],
    committedById: nextCommitted,
    ...focusPatch(model, 'status-receipt'),
    statusReceipt: `Demo preview (simulated): applied regeneration preview after a simulated grounding and Pangram 4.2 check (${draftNote}no Pangram call was made).`,
  };
}
