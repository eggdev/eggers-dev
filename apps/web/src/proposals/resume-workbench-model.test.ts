import { expect, test } from 'bun:test';

import { Schema } from 'effect';

import * as Bank from '@/src/proposals/testing/resume-workbench-bank-ops';
import * as Data from '@/src/proposals/testing/resume-workbench-data';
import * as M from '@/src/proposals/testing/resume-workbench-model';
import * as S from '@/src/proposals/testing/resume-workbench-schema';

const roleId = 'birch-signal';
const bulletId = 'bs-1';
const base = S.initFrameModel({
  frameKey: 'a-phone',
  direction: 'a',
  initialSelectedId: bulletId,
  initialRefusedDraft: undefined,
});

test('a refused draft survives restoration without changing the confirmed wording', () => {
  const props = Schema.decodeUnknownSync(S.FrameProps)({
    frameKey: 'a-refused',
    direction: 'a',
    desktop: false,
    initialSelectedId: bulletId,
    initialRefusedDraft: Data.refusedSampleDraft,
  });
  const initial = S.initFrameModel({
    ...props,
    initialSelectedId: props.initialSelectedId,
    initialRefusedDraft: props.initialRefusedDraft,
  });
  const restored = Schema.decodeUnknownSync(Schema.fromJsonString(S.FrameModel))(
    JSON.stringify(initial),
  );
  expect(restored.refusalById[bulletId]).toContain('Fact 14');
  expect(S.hasDirtyDraft(restored, bulletId, 'confirmed')).toBe(true);
  expect(S.confirmedTextOf(restored, bulletId, 'confirmed')).toBe('confirmed');
  expect(S.draftTextOf(restored, bulletId, 'confirmed')).toBe(Data.refusedSampleDraft);
  const discarded = { ...restored, ...M.discardDraftModel(restored, bulletId) };
  expect(S.hasDirtyDraft(discarded, bulletId, 'confirmed')).toBe(false);
  expect(discarded.refusalById[bulletId]).toBeUndefined();
});

const sequence = (model: S.Model) => M.buildRegenSnapshot(model).map((role) => role.roleId);

test('present roles lead regardless of priority and restore returns to the chosen priority', () => {
  expect(sequence(base)).toEqual([roleId, 'lumen-vale', 'kitefern']);
  for (const { value: priority } of Data.priorityOptions) {
    const change = S.FrameMessage.SetPriority({ roleId, priority });
    expect(Schema.is(S.FrameMessage)(change)).toBe(true);
    const changed = { ...base, ...M.setPriorityModel(base, change.roleId, change.priority) };
    if (priority === 'omit') {
      expect(sequence(changed)).toEqual(['lumen-vale', 'kitefern']);
      continue;
    }
    expect(sequence(changed)).toEqual([roleId, 'lumen-vale', 'kitefern']);
    const omitted = { ...changed, ...M.setPriorityModel(changed, roleId, 'omit') };
    const restored = { ...omitted, ...M.restoreRoleModel(omitted, roleId) };
    expect(restored.priorities[roleId]).toBe(priority);
    expect(sequence(restored)).toEqual(sequence(changed));
  }
});

test('equal dates and priority preserve the supplied role order in both directions', () => {
  const seed = Data.initialRoles[0] as Data.SampleRole;
  const roles = ['z', 'a'].map((id) => ({
    ...seed,
    id,
    active: false,
    startKey: '2023-01',
    endKey: '2025-09',
  }));
  expect(Data.orderRolesForResume(roles).map((role) => role.id)).toEqual(['z', 'a']);
  expect(Data.orderRolesForResume(roles.toReversed()).map((role) => role.id)).toEqual(['a', 'z']);
});

test('orderRolesForResume sorts present first, descending end date, descending start date, then priority tie-breaker', () => {
  const seed = Data.initialRoles[0] as Data.SampleRole;
  const role = (
    id: string,
    active: boolean,
    startKey: string,
    endKey: string,
    priority: Data.RolePriority,
  ): Data.SampleRole => ({
    ...seed,
    id,
    active,
    startKey,
    endKey,
    priority,
  });

  const ordered = Data.orderRolesForResume([
    role('omitted-present', true, '2026-01', '9999-99', 'omit'),
    role('ended-older-primary', false, '2024-01', '2025-12', 'primary'),
    role('ended-tie-early', false, '2024-07', '2026-09', 'early'),
    role('ended-tie-primary', false, '2024-07', '2026-09', 'primary'),
    role('ended-overlap-earlier-start', false, '2023-01', '2026-09', 'primary'),
    role('present-earlier-start-primary', true, '2023-05', '9999-99', 'primary'),
    role('present-later-start-early', true, '2024-07', '9999-99', 'early'),
    role('present-later-start-concurrent', true, '2024-07', '9999-99', 'concurrent'),
  ]);

  expect(ordered.map((r) => r.id)).toEqual([
    'present-later-start-concurrent',
    'present-later-start-early',
    'present-earlier-start-primary',
    'ended-tie-primary',
    'ended-tie-early',
    'ended-overlap-earlier-start',
    'ended-older-primary',
    'omitted-present',
  ]);
});

test('adding and moving a bank fact invalidates stale previews and keeps its citation', () => {
  const before = {
    ...base,
    regenPhase: 'ready' as const,
    regenSnapshot: M.buildRegenSnapshot(base),
  };
  const added = { ...before, ...Bank.addFactBulletModel(before, roleId, 'fact-22') };
  expect(added.regenPhase).toBe('idle');
  expect(added.regenSnapshot).toEqual([]);
  const id = 'added-fact-22';
  const moved = { ...added, ...Bank.moveBulletModel(added, roleId, id, -1) };
  const owner = M.ownerRoleOf(moved, id);
  const bullet = owner?.bullets[1];
  if (!owner || !bullet) {
    throw new Error('Expected the inserted bullet in the second position');
  }
  expect(bullet.id).toBe(id);
  expect(Data.citationForBullet(owner, bullet).studioPath).toContain('line=added-fact-22#fact-22');
  expect(S.pluralCount(owner.unusedFacts.length, 'unused fact')).toBe('1 unused fact');
  const removed = { ...moved, ...Bank.confirmRemoveBulletModel(moved, id) };
  expect(M.visibleRolesOf(removed)).toEqual(M.visibleRolesOf(base));
});

test('staged swaps survive canceled overwrites and offline saves without replacing a bullet', () => {
  const staged = { ...base, ...Bank.replaceWithFactModel(base, roleId, bulletId, 'fact-22') };
  const pending = {
    ...staged,
    confirmOverwriteItemId: bulletId,
    confirmOverwriteFactId: 'fact-25',
  };
  const kept = { ...pending, ...M.clearOverwriteConfirm };
  const candidate = M.stagedCandidateOf(kept, roleId, bulletId);
  const owner = M.ownerRoleOf(kept, bulletId);
  if (!owner || !candidate) {
    throw new Error('Expected the staged fact on the original role');
  }
  expect(Data.citationForCandidate(owner, candidate, bulletId).studioPath).toContain(
    'line=bs-1#fact-22',
  );
  const save = (model: S.Model, offline: boolean) => ({
    ...model,
    ...M.commitDraftModel(model, bulletId, 'original', 'bullet', offline),
  });
  const local = save(kept, true);
  expect(local.draftById[bulletId]).toBe(candidate.draftedBullet);
  expect(local.committedById).toEqual({});
  expect(M.visibleRolesOf(local)).toEqual(M.visibleRolesOf(base));
  const saved = save(local, false);
  expect(saved.committedById['added-fact-22']).toBe(candidate.draftedBullet);
  expect(saved.stagedSwapByBulletId).toEqual({});
  expect(M.ownerRoleOf(saved, bulletId)).toBeUndefined();
});

test('applying a preview preserves a separate unsaved line draft', () => {
  const edited = { ...base, ...M.stageRewriteModel(base, bulletId, 'Local draft') };
  const ready = {
    ...edited,
    regenPhase: 'ready' as const,
    regenSnapshot: M.buildRegenSnapshot(edited),
  };
  const applied = { ...ready, ...M.applyVerifiedRegenModel(ready) };
  expect(applied.regenPhase).toBe('idle');
  expect(applied.regenSnapshot).toEqual([]);
  expect(applied.committedById[Data.summaryItemId]).toBe(Data.sampleHeader.summaryRewrite);
  expect(applied.draftById[bulletId]).toBe('Local draft');
  expect(applied.committedById[bulletId]).toBe(Data.initialRoles[0]?.bullets[0]?.rewriteText);
});
