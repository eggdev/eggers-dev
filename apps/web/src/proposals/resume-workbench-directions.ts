import { Html } from 'effect/ui/html';

import * as BankOps from '@/src/proposals/resume-workbench-bank-ops';
import * as DirA from '@/src/proposals/resume-workbench-direction-a';
import * as M from '@/src/proposals/resume-workbench-model';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Storage from '@/src/proposals/resume-workbench-storage';

const { FrameMessage, FrameModel, FrameProps } = S;
type Model = S.Model;
type Patch = Partial<Model>;
type Props = typeof FrameProps.Type;
type UpdateCtx<R> = {
  readonly props: Props;
  readonly model: Model;
  readonly evolve: (patch: Patch) => R;
};

const offlineWriteBlockedReceipt =
  'Refresh failed: choose Retry refresh above before changing confirmed resume lines.';

const isSyncOffline = (props: Props, model: Model): boolean =>
  props.bannerKind === 'retry' && !model.retryReconnected;

function commit<R>(ctx: UpdateCtx<R>, patch: Patch, focusTarget?: string | undefined): R {
  const next =
    focusTarget === undefined ? patch : { ...patch, ...M.focusPatch(ctx.model, focusTarget) };
  Storage.saveFrameModel(ctx.props.frameKey, { ...ctx.model, ...next });
  return ctx.evolve(next);
}

function commitOnline<R>(
  ctx: UpdateCtx<R>,
  makePatch: () => Patch,
  focusTarget?: string | undefined,
): R {
  return isSyncOffline(ctx.props, ctx.model)
    ? ctx.evolve({ statusReceipt: offlineWriteBlockedReceipt })
    : commit(ctx, makePatch(), focusTarget);
}

function commitOverwriteOr<R>(
  ctx: UpdateCtx<R>,
  itemId: string,
  initialText: string,
  factId: string,
  keepTarget: string,
  stage: () => Patch,
): R {
  return S.hasDirtyDraft(ctx.model, itemId, initialText)
    ? commit(ctx, { confirmOverwriteItemId: itemId, confirmOverwriteFactId: factId }, keepTarget)
    : commit(ctx, stage());
}

export const DirectionFrame = Html.component({
  name: 'ResumeWorkbenchDirectionFrame',
  props: FrameProps,
  model: FrameModel,
  message: FrameMessage,
}).make({
  init: ({ props }) =>
    Storage.loadFrameModel(
      props.frameKey,
      S.initFrameModel({
        frameKey: props.frameKey,
        direction: props.direction,
        initialSelectedId: props.initialSelectedId,
        initialRefusedDraft: props.initialRefusedDraft,
      }),
    ),
  update: {
    OpenEditor: ($, { itemId }) =>
      commit(
        $,
        {
          selectedItemId: itemId,
          ...M.clearAllConfirms,
        },
        `editor-${itemId}`,
      ),
    CloseEditor: ($) =>
      commit(
        $,
        { selectedItemId: '', ...M.clearAllConfirms },
        $.model.selectedItemId === '' ? '' : `trigger-${$.model.selectedItemId}`,
      ),
    ToggleBankPicker: ($, { roleId }) =>
      commit($, { openBankRoleId: $.model.openBankRoleId === roleId ? '' : roleId }),
    ToggleMoreActions: ($) =>
      commit($, { moreActionsOpen: !$.model.moreActionsOpen, confirmRegenerate: false }),
    ToggleOmitted: ($) => commit($, { omittedOpen: !$.model.omittedOpen }),
    SetPriority: ($, { roleId, priority }) =>
      commitOnline($, () => M.setPriorityModel($.model, roleId, priority)),
    RestoreRole: ($, { roleId }) => commitOnline($, () => M.restoreRoleModel($.model, roleId)),
    UpdateDraft: ($, { itemId, value }) => commit($, M.stageDraftFields($.model, itemId, value)),
    RequestRewrite: ($, { itemId, initialText, rewriteText }) =>
      commitOverwriteOr($, itemId, initialText, '', `keep-draft-${itemId}`, () =>
        M.stageRewriteModel($.model, itemId, rewriteText),
      ),
    ConfirmRewriteOverwrite: ($, { itemId, rewriteText }) =>
      commit($, M.stageRewriteModel($.model, itemId, rewriteText)),
    CancelOverwrite: ($, { returnTarget }) => commit($, M.clearOverwriteConfirm, returnTarget),
    RestoreCitedDraft: ($, { itemId, citedText }) =>
      commit(
        $,
        {
          ...M.stageDraftFields($.model, itemId, citedText),
          statusReceipt: 'Restored cited wording into draft. Choose Save to confirm.',
        },
        `editor-${itemId}`,
      ),
    CommitDraft: ($, { itemId, fallbackText, label }) =>
      commit(
        $,
        M.commitDraftModel($.model, itemId, fallbackText, label, isSyncOffline($.props, $.model)),
      ),
    DiscardDraft: ($, { itemId }) => commit($, M.discardDraftModel($.model, itemId)),
    MoveBullet: ($, { roleId, bulletId, delta }) =>
      commitOnline($, () => BankOps.moveBulletModel($.model, roleId, bulletId, delta)),
    ReplaceWithFact: ($, { roleId, bulletId, factId }) =>
      commitOnline($, () => BankOps.replaceWithFactModel($.model, roleId, bulletId, factId)),
    AddFactBullet: ($, { roleId, factId }) =>
      commitOnline($, () => BankOps.addFactBulletModel($.model, roleId, factId)),
    AskRemoveBullet: ($, { bulletId }) =>
      commitOnline($, () => ({ confirmRemoveId: bulletId }), `keep-remove-${bulletId}`),
    CancelRemoveBullet: ($, { bulletId }) =>
      commit($, { confirmRemoveId: '' }, `ask-remove-${bulletId}`),
    ConfirmRemoveBullet: ($, { bulletId }) =>
      commitOnline($, () => BankOps.confirmRemoveBulletModel($.model, bulletId)),
    AskRegenerate: ($) => commitOnline($, () => ({ confirmRegenerate: true }), 'keep-regenerate'),
    CancelRegenerate: ($) => commit($, { confirmRegenerate: false }, 'ask-regenerate'),
    ConfirmRegenerate: ($) =>
      commitOnline(
        $,
        () => ({
          confirmRegenerate: false,
          moreActionsOpen: false,
          regenPhase: 'verifying',
          regenSnapshot: M.buildRegenSnapshot($.model),
          ...M.clearOverwriteConfirm,
          statusReceipt:
            'Demo preview: verifying fresh draft — confirmed lines stay live until you review and apply.',
        }),
        'cancel-regeneration',
      ),
    CompleteRegenVerification: ($) =>
      $.model.regenPhase === 'verifying'
        ? commit($, {
            regenPhase: 'ready',
            statusReceipt:
              'Demo preview (simulated): fresh draft previewed against bank facts. No Pangram call was made. Review proposed lines below before applying.',
          })
        : $.model,
    ApplyVerifiedRegeneration: ($) =>
      $.model.regenPhase !== 'ready' || isSyncOffline($.props, $.model)
        ? $.model
        : commit($, M.applyVerifiedRegenModel($.model)),
    CancelQueuedRegeneration: ($) =>
      commit(
        $,
        {
          regenPhase: 'idle',
          regenSnapshot: [],
          statusReceipt: 'Canceled regeneration. Confirmed resume lines stayed live.',
        },
        'more-actions-toggle',
      ),
    RetrySync: ($) =>
      commit(
        $,
        {
          retryReconnected: true,
          statusReceipt:
            'Demo preview: refreshed your resume — confirmed lines are up to date. Save any open draft when ready.',
        },
        'status-receipt',
      ),
    DemoReceipt: ($, { note }) => commit($, { statusReceipt: note }),
  },
  view: (h, model) => {
    const { frameKey, desktop, bannerKind = 'none' } = h.props;
    return DirA.renderDirectionA(
      h,
      frameKey,
      model,
      desktop,
      bannerKind === 'offline',
      isSyncOffline(h.props, model),
      DirA.renderOperationalBanner(h, model, bannerKind),
    );
  },
});
