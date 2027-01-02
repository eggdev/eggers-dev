import * as Data from '@/src/proposals/resume-workbench-data';
import { validateDraftAgainstSource } from '@/src/proposals/resume-workbench-grounding';
import * as S from '@/src/proposals/resume-workbench-schema';

type Model = S.Model;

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

export function allCandidatesOfRawRole(
  role: Data.SampleRole,
): ReadonlyArray<Data.BankFactCandidate> {
  return [...role.unusedFacts, ...role.bullets.map(candidateFromBullet)];
}

export function stagedCandidateOf(
  model: Model,
  roleId: string,
  bulletId: string,
): Data.BankFactCandidate | undefined {
  const stagedFactId = model.stagedSwapByBulletId[bulletId];
  if (stagedFactId === undefined) {
    return undefined;
  }
  const rawRole = Data.initialRoles.find((r) => r.id === roleId);
  return rawRole ? allCandidatesOfRawRole(rawRole).find((f) => f.id === stagedFactId) : undefined;
}

export function visibleRolesOf(model: Model): ReadonlyArray<Data.SampleRole> {
  const hydrated = Data.initialRoles.map((role) => {
    const priority = model.priorities[role.id] ?? role.priority;
    const allPossibleCandidates = allCandidatesOfRawRole(role);
    const addedBullets = allPossibleCandidates
      .filter((fact) => model.addedFactIds.includes(fact.id))
      .map(bulletFromCandidate);
    const pool = new Map<string, Data.SampleBullet>();
    for (const bullet of [...role.bullets, ...addedBullets]) {
      if (!model.removedBulletIds.includes(bullet.id)) {
        pool.set(bullet.id, bullet);
      }
    }
    const order = model.bulletOrderByRole[role.id] ?? [];
    const ordered: Data.SampleBullet[] = [];
    for (const id of order) {
      const found = pool.get(id);
      if (found) {
        ordered.push(found);
        pool.delete(id);
      }
    }
    for (const extra of pool.values()) {
      ordered.push(extra);
    }
    const activeFactIds = new Set(ordered.map((b) => b.factId));
    const unusedFacts = allPossibleCandidates.filter((f) => !activeFactIds.has(f.id));
    return { ...role, priority, bullets: ordered, unusedFacts };
  });
  return Data.orderRolesForResume(hydrated);
}

export function invalidateRegenIfActive(
  model: Model,
  baseReceipt: string,
): {
  readonly regenPhase: 'idle';
  readonly regenSnapshot: ReadonlyArray<never>;
  readonly statusReceipt: string;
} {
  if (model.regenPhase === 'idle') {
    return { regenPhase: 'idle', regenSnapshot: [], statusReceipt: baseReceipt };
  }
  return {
    regenPhase: 'idle',
    regenSnapshot: [],
    statusReceipt: `${baseReceipt} Cleared the previous regeneration preview because resume lines changed.`,
  };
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
  let nextLastNonOmit = model.lastNonOmitPriorities;
  if (priority === 'omit') {
    if (current !== 'omit') {
      nextLastNonOmit = { ...model.lastNonOmitPriorities, [roleId]: current };
    }
  } else {
    nextLastNonOmit = { ...model.lastNonOmitPriorities, [roleId]: priority };
  }
  const closingPhoneSheet = priority === 'omit' && model.phoneSheetRoleId === roleId;
  const roleDisappears =
    priority === 'omit' &&
    !fromDesktopShelf &&
    (model.phoneSheetRoleId === '' || closingPhoneSheet);
  let nextFocusTarget = model.focusTarget;
  let nextFocusSeq = model.focusSeq;
  if (roleDisappears) {
    nextFocusTarget = 'omitted-toggle';
    nextFocusSeq = model.focusSeq + 1;
  } else if (!fromDesktopShelf) {
    nextFocusTarget = `prio-picker-${roleId}`;
    nextFocusSeq = model.focusSeq + 1;
  }
  return {
    priorities: { ...model.priorities, [roleId]: priority },
    lastNonOmitPriorities: nextLastNonOmit,
    omittedOpen: priority === 'omit' ? true : model.omittedOpen,
    phoneSheetRoleId: closingPhoneSheet ? '' : model.phoneSheetRoleId,
    focusTarget: nextFocusTarget,
    focusSeq: nextFocusSeq,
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
    focusTarget: `restored-role-${roleId}`,
    focusSeq: model.focusSeq + 1,
    ...invalidateRegenIfActive(model, `Restored role to ${Data.priorityBadgeLabel[restored]}.`),
  };
}

export function stageRewriteModel(
  model: Model,
  itemId: string,
  rewriteText: string,
): Partial<Model> {
  const { [itemId]: _cleared, ...restRefusals } = model.refusalById;
  return {
    draftById: { ...model.draftById, [itemId]: rewriteText },
    refusalById: restRefusals,
    confirmOverwriteItemId: '',
    confirmOverwriteFactId: '',
    focusTarget: `editor-${itemId}`,
    focusSeq: model.focusSeq + 1,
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
  const roles = visibleRolesOf(model);
  const role = roles.find((r) => r.bullets.some((b) => b.id === itemId));
  const bullet = role?.bullets.find((b) => b.id === itemId);
  if (!bullet || !role) {
    return null;
  }
  const staged = stagedCandidateOf(model, role.id, itemId);
  if (staged !== undefined) {
    return {
      corpus: [
        `${role.employer} (${role.dates})`,
        role.title,
        staged.projectTitle,
        staged.text,
        staged.draftedBullet,
      ].join('. '),
      sourceName: `Fact ${staged.factNumber}`,
      sourceExcerpt: staged.text,
      itemKind: 'bullet' as const,
    };
  }
  return {
    corpus: [
      `${role.employer} (${role.dates})`,
      role.title,
      bullet.projectTitle,
      bullet.factText,
      bullet.text,
      bullet.rewriteText,
    ].join('. '),
    sourceName: `Fact ${bullet.factNumber}`,
    sourceExcerpt: bullet.factText,
    itemKind: 'bullet' as const,
  };
}

export function cleanKeys(
  rec: Readonly<globalThis.Record<string, string>>,
  drop: ReadonlySet<string>,
): globalThis.Record<string, string> {
  return Object.fromEntries(Object.entries(rec).filter(([k]) => !drop.has(k)));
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
      return {
        draftById: { ...model.draftById, [itemId]: nextText },
        refusalById: { ...model.refusalById, [itemId]: refusal },
        selectedItemId: itemId,
        confirmOverwriteItemId: '',
        confirmOverwriteFactId: '',
        focusTarget: `editor-${itemId}`,
        focusSeq: model.focusSeq + 1,
        statusReceipt: '',
      };
    }
  }
  if (syncOffline) {
    const { [itemId]: _clearedRefusal, ...restRefusals } = model.refusalById;
    return {
      draftById: { ...model.draftById, [itemId]: nextText },
      refusalById: restRefusals,
      selectedItemId: '',
      confirmOverwriteItemId: '',
      confirmOverwriteFactId: '',
      focusTarget: `trigger-${itemId}`,
      focusSeq: model.focusSeq + 1,
      statusReceipt: `Saved ${label} in draft. Last confirmed wording stays public until you reconnect and save.`,
    };
  }
  const stagedFactId = model.stagedSwapByBulletId[itemId];
  if (stagedFactId !== undefined) {
    const ownerRole = visibleRolesOf(model).find((r) => r.bullets.some((b) => b.id === itemId));
    const staged = ownerRole ? stagedCandidateOf(model, ownerRole.id, itemId) : undefined;
    const usedElsewhere =
      ownerRole?.bullets.some((b) => b.id !== itemId && b.factId === stagedFactId) ?? false;
    if (usedElsewhere) {
      return {
        draftById: { ...model.draftById, [itemId]: nextText },
        refusalById: {
          ...model.refusalById,
          [itemId]: `Fact ${staged?.factNumber ?? ''} is already confirmed on another bullet in this role. Discard this staged swap or choose a different unused bank fact so neither confirmed bullet is overwritten.`,
        },
        selectedItemId: itemId,
        confirmOverwriteItemId: '',
        confirmOverwriteFactId: '',
        focusTarget: `editor-${itemId}`,
        focusSeq: model.focusSeq + 1,
        statusReceipt: '',
      };
    }
    const addedId = `added-${stagedFactId}`;
    const nextOrder = (ownerRole ? ownerRole.bullets.map((b) => b.id) : []).map((id) =>
      id === itemId ? addedId : id,
    );
    const strippedOld = itemId.startsWith('added-') ? itemId.slice('added-'.length) : '';
    const drop = new Set([itemId, addedId]);
    return {
      addedFactIds: [
        ...model.addedFactIds.filter((id) => id !== strippedOld && id !== stagedFactId),
        stagedFactId,
      ],
      removedBulletIds: itemId.startsWith('added-')
        ? model.removedBulletIds
        : [...model.removedBulletIds, itemId],
      bulletOrderByRole: ownerRole
        ? { ...model.bulletOrderByRole, [ownerRole.id]: nextOrder }
        : model.bulletOrderByRole,
      committedById: { ...cleanKeys(model.committedById, drop), [addedId]: nextText },
      draftById: cleanKeys(model.draftById, drop),
      stagedSwapByBulletId: cleanKeys(model.stagedSwapByBulletId, drop),
      refusalById: cleanKeys(model.refusalById, drop),
      selectedItemId: '',
      confirmOverwriteItemId: '',
      confirmOverwriteFactId: '',
      focusTarget: `trigger-${addedId}`,
      focusSeq: model.focusSeq + 1,
      ...invalidateRegenIfActive(
        model,
        `Demo preview: saved Fact ${staged?.factNumber ?? ''} bullet (simulated local source check; live Studio runs grounding and Pangram 4.2 gates).`,
      ),
    };
  }
  const drop = new Set([itemId]);
  return {
    committedById: { ...model.committedById, [itemId]: nextText },
    draftById: cleanKeys(model.draftById, drop),
    refusalById: cleanKeys(model.refusalById, drop),
    selectedItemId: '',
    confirmOverwriteItemId: '',
    confirmOverwriteFactId: '',
    focusTarget: `trigger-${itemId}`,
    focusSeq: model.focusSeq + 1,
    ...invalidateRegenIfActive(
      model,
      `Demo preview: saved ${label} (simulated local source check; live Studio runs grounding and Pangram 4.2 gates).`,
    ),
  };
}

export function discardDraftModel(model: Model, itemId: string): Partial<Model> {
  const drop = new Set([itemId]);
  return {
    draftById: cleanKeys(model.draftById, drop),
    stagedSwapByBulletId: cleanKeys(model.stagedSwapByBulletId, drop),
    refusalById: cleanKeys(model.refusalById, drop),
    confirmOverwriteItemId: '',
    confirmOverwriteFactId: '',
    focusTarget: `editor-${itemId}`,
    focusSeq: model.focusSeq + 1,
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
  const hasDrafts = S.hasAnyStoredDraft(model) || S.hasAnyStagedSwap(model);
  return {
    regenPhase: 'idle',
    regenSnapshot: [],
    committedById: nextCommitted,
    focusTarget: 'status-receipt',
    focusSeq: model.focusSeq + 1,
    statusReceipt: hasDrafts
      ? 'Demo preview (simulated): applied regeneration preview after a simulated grounding and Pangram 4.2 check (unsaved drafts preserved; no Pangram call was made).'
      : 'Demo preview (simulated): applied regeneration preview after a simulated grounding and Pangram 4.2 check (no Pangram call was made).',
  };
}
