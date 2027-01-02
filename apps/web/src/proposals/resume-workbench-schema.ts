import { Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import type { Html } from 'effect/ui/html';

import * as Data from '@/src/proposals/resume-workbench-data';
import { validateDraftAgainstSource } from '@/src/proposals/resume-workbench-grounding';

const NonOmitPrioritySchema = Schema.Literals(['primary', 'concurrent', 'early']);
const RolePrioritySchema = Schema.Literals(['primary', 'concurrent', 'early', 'omit']);
const BannerKindSchema = Schema.Literals(['none', 'retry', 'offline']);
const RegenPhaseSchema = Schema.Literals(['idle', 'verifying', 'ready']);

export const FrameProps = Schema.Struct({
  frameKey: Schema.String,
  direction: Schema.Literals(['a', 'b', 'c']),
  desktop: Schema.Boolean,
  initialSelectedId: Schema.optionalKey(Schema.String),
  initialRefusedDraft: Schema.optionalKey(Schema.String),
  bannerKind: Schema.optionalKey(BannerKindSchema),
});

const RegenSnapshotRoleSchema = Schema.Struct({
  roleId: Schema.String,
  employer: Schema.String,
  title: Schema.String,
  bullets: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      text: Schema.String,
    }),
  ),
});

export const FrameModel = Schema.Struct({
  frameKey: Schema.String,
  selectedItemId: Schema.String,
  activeRoleId: Schema.String,
  openBankRoleId: Schema.String,
  phoneSheetRoleId: Schema.String,
  moreActionsOpen: Schema.Boolean,
  omittedOpen: Schema.Boolean,
  confirmRemoveId: Schema.String,
  confirmOverwriteItemId: Schema.String,
  confirmOverwriteFactId: Schema.String,
  confirmRegenerate: Schema.Boolean,
  regenPhase: RegenPhaseSchema,
  regenSnapshot: Schema.Array(RegenSnapshotRoleSchema),
  retryReconnected: Schema.Boolean,
  drawerCloseThreshold: Schema.Number,
  focusTarget: Schema.String,
  focusSeq: Schema.Number,
  addedFactIds: Schema.Array(Schema.String),
  removedBulletIds: Schema.Array(Schema.String),
  bulletOrderByRole: Schema.Record(Schema.String, Schema.Array(Schema.String)),
  priorities: Schema.Record(Schema.String, RolePrioritySchema),
  lastNonOmitPriorities: Schema.Record(Schema.String, NonOmitPrioritySchema),
  committedById: Schema.Record(Schema.String, Schema.String),
  draftById: Schema.Record(Schema.String, Schema.String),
  stagedSwapByBulletId: Schema.Record(Schema.String, Schema.String),
  refusalById: Schema.Record(Schema.String, Schema.String),
  statusReceipt: Schema.String,
});

export const FrameMessage = UiSchema.TaggedEnum({
  OpenEditor: { itemId: Schema.String, roleId: Schema.String },
  CloseEditor: {},
  FocusRole: { roleId: Schema.String, fromOutline: Schema.optionalKey(Schema.Boolean) },
  FocusShelfEvidence: { roleId: Schema.String, bulletId: Schema.String },
  ReturnToDraftEditor: { itemId: Schema.String },
  ToggleBankPicker: { roleId: Schema.String },
  OpenPhoneSheet: { roleId: Schema.String },
  ClosePhoneSheet: {},
  ToggleMoreActions: {},
  ToggleOmitted: {},
  SetPriority: {
    roleId: Schema.String,
    priority: RolePrioritySchema,
    fromDesktopShelf: Schema.optionalKey(Schema.Boolean),
  },
  RestoreRole: { roleId: Schema.String },
  UpdateDraft: { itemId: Schema.String, value: Schema.String },
  RequestRewrite: {
    itemId: Schema.String,
    initialText: Schema.String,
    rewriteText: Schema.String,
  },
  ConfirmRewriteOverwrite: { itemId: Schema.String, rewriteText: Schema.String },
  CancelOverwrite: { returnTarget: Schema.String },
  RestoreCitedDraft: { itemId: Schema.String, citedText: Schema.String },
  CommitDraft: { itemId: Schema.String, fallbackText: Schema.String, label: Schema.String },
  DiscardDraft: { itemId: Schema.String },
  MoveBullet: { roleId: Schema.String, bulletId: Schema.String, delta: Schema.Int },
  AddFactBullet: { roleId: Schema.String, factId: Schema.String },
  RequestReplaceWithFact: {
    roleId: Schema.String,
    bulletId: Schema.String,
    initialText: Schema.String,
    factId: Schema.String,
  },
  ConfirmReplaceWithFact: {
    roleId: Schema.String,
    bulletId: Schema.String,
    factId: Schema.String,
  },
  AskRemoveBullet: { bulletId: Schema.String },
  CancelRemoveBullet: { bulletId: Schema.String },
  ConfirmRemoveBullet: { bulletId: Schema.String },
  AskRegenerate: {},
  CancelRegenerate: {},
  ConfirmRegenerate: {},
  CompleteRegenVerification: {},
  ApplyVerifiedRegeneration: {},
  CancelQueuedRegeneration: {},
  SetDrawerThreshold: { threshold: Schema.Number },
  RetrySync: {},
  DemoReceipt: { note: Schema.String },
});

export type H = Html.H<typeof FrameMessage.Type>;
export type Model = typeof FrameModel.Type;

export function pluralCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function initialNonOmitMap(): globalThis.Record<string, Data.NonOmitPriority> {
  return Object.fromEntries(
    Data.initialRoles.map((role) => [
      role.id,
      role.priority === 'omit' ? 'primary' : role.priority,
    ]),
  );
}

export function initFrameModel(options: {
  readonly frameKey?: string;
  readonly direction: 'a' | 'b' | 'c';
  readonly initialSelectedId: string | undefined;
  readonly initialRefusedDraft: string | undefined;
}): Model {
  const selectedItemId = options.initialSelectedId ?? '';
  const activeRoleId = options.direction === 'c' && selectedItemId === '' ? '' : 'birch-signal';
  const refusedDraft = options.initialRefusedDraft;
  const draftById: globalThis.Record<string, string> =
    selectedItemId !== '' && refusedDraft !== undefined ? { [selectedItemId]: refusedDraft } : {};
  const refusalById: globalThis.Record<string, string> = {};
  if (selectedItemId !== '' && refusedDraft !== undefined) {
    const bullet = Data.initialRoles.flatMap((r) => r.bullets).find((b) => b.id === selectedItemId);
    if (bullet) {
      const err = validateDraftAgainstSource(
        refusedDraft,
        `${bullet.factText} ${bullet.text} ${bullet.rewriteText}`,
        `Fact ${bullet.factNumber}`,
        bullet.factText,
        'bullet',
      );
      if (err !== null) {
        refusalById[selectedItemId] = err;
      }
    }
  }
  return {
    frameKey: options.frameKey ?? '',
    selectedItemId,
    activeRoleId,
    openBankRoleId: '',
    phoneSheetRoleId: '',
    moreActionsOpen: false,
    omittedOpen: false,
    confirmRemoveId: '',
    confirmOverwriteItemId: '',
    confirmOverwriteFactId: '',
    confirmRegenerate: false,
    regenPhase: 'idle',
    regenSnapshot: [],
    retryReconnected: false,
    drawerCloseThreshold: 0.2,
    focusTarget: '',
    focusSeq: 0,
    addedFactIds: [],
    removedBulletIds: [],
    bulletOrderByRole: Object.fromEntries(
      Data.initialRoles.map((role) => [role.id, role.bullets.map((b) => b.id)]),
    ),
    priorities: {},
    lastNonOmitPriorities: initialNonOmitMap(),
    committedById: {},
    draftById,
    stagedSwapByBulletId: {},
    refusalById,
    statusReceipt: '',
  };
}

export function confirmedTextOf(model: Model, itemId: string, initialText: string): string {
  return model.committedById[itemId] ?? initialText;
}

export function draftTextOf(model: Model, itemId: string, initialText: string): string {
  return model.draftById[itemId] ?? confirmedTextOf(model, itemId, initialText);
}

export function hasDirtyDraft(model: Model, itemId: string, initialText: string): boolean {
  if (model.stagedSwapByBulletId[itemId] !== undefined) {
    return true;
  }
  const draft = model.draftById[itemId];
  return draft !== undefined && draft !== confirmedTextOf(model, itemId, initialText);
}

export function hasAnyStoredDraft(model: Model): boolean {
  for (const key in model.draftById) {
    if (Object.hasOwn(model.draftById, key)) {
      return true;
    }
  }
  return false;
}

export function hasAnyStagedSwap(model: Model): boolean {
  for (const key in model.stagedSwapByBulletId) {
    if (Object.hasOwn(model.stagedSwapByBulletId, key)) {
      return true;
    }
  }
  return false;
}

export function restorePriorityFor(model: Model, roleId: string): Data.NonOmitPriority {
  const saved = model.lastNonOmitPriorities[roleId];
  if (saved !== undefined) {
    return saved;
  }
  const initial = Data.initialRoles.find((r) => r.id === roleId)?.priority;
  return initial === undefined || initial === 'omit' ? 'primary' : initial;
}
