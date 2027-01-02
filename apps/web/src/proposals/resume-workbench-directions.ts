import { Html } from 'effect/ui/html';

import * as BankOps from '@/src/proposals/resume-workbench-bank-ops';
import * as DirA from '@/src/proposals/resume-workbench-direction-a';
import { renderDirectionB } from '@/src/proposals/resume-workbench-direction-b';
import { renderDirectionC } from '@/src/proposals/resume-workbench-direction-c';
import * as M from '@/src/proposals/resume-workbench-model';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Storage from '@/src/proposals/resume-workbench-storage';

const { FrameMessage, FrameModel, FrameProps } = S;
type Model = S.Model;

const offlineWriteBlockedReceipt =
  'Refresh failed: choose Retry refresh above before changing confirmed resume lines.';

function savePatch(frameKey: string, prev: Model, patch: Partial<Model>): Partial<Model> {
  Storage.saveFrameModel(frameKey, { ...prev, ...patch });
  return patch;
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
    OpenEditor: ($, { itemId, roleId }) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          selectedItemId: itemId,
          activeRoleId: roleId === '' ? $.model.activeRoleId : roleId,
          confirmRemoveId: '',
          confirmOverwriteItemId: '',
          confirmOverwriteFactId: '',
          focusTarget: `editor-${itemId}`,
          focusSeq: $.model.focusSeq + 1,
        }),
      ),
    CloseEditor: ($) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          selectedItemId: '',
          confirmRemoveId: '',
          confirmOverwriteItemId: '',
          confirmOverwriteFactId: '',
          focusTarget: $.model.selectedItemId === '' ? '' : `trigger-${$.model.selectedItemId}`,
          focusSeq: $.model.focusSeq + 1,
        }),
      ),
    FocusRole: ($, { roleId, fromOutline }) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          activeRoleId: roleId,
          focusTarget:
            fromOutline === true && roleId !== '' ? `c-role-${roleId}` : $.model.focusTarget,
          focusSeq: fromOutline === true && roleId !== '' ? $.model.focusSeq + 1 : $.model.focusSeq,
        }),
      ),
    FocusShelfEvidence: ($, { roleId, bulletId }) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          activeRoleId: roleId,
          focusTarget: `shelf-comparison-${bulletId}`,
          focusSeq: $.model.focusSeq + 1,
        }),
      ),
    ReturnToDraftEditor: ($, { itemId }) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          focusTarget: `editor-${itemId}`,
          focusSeq: $.model.focusSeq + 1,
        }),
      ),
    ToggleBankPicker: ($, { roleId }) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          openBankRoleId: $.model.openBankRoleId === roleId ? '' : roleId,
        }),
      ),
    OpenPhoneSheet: ($, { roleId }) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, { phoneSheetRoleId: roleId, activeRoleId: roleId }),
      ),
    ClosePhoneSheet: ($) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          phoneSheetRoleId: '',
          focusTarget:
            $.model.phoneSheetRoleId === '' ? '' : `sheet-trigger-${$.model.phoneSheetRoleId}`,
          focusSeq: $.model.focusSeq + 1,
        }),
      ),
    ToggleMoreActions: ($) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          moreActionsOpen: !$.model.moreActionsOpen,
          confirmRegenerate: false,
        }),
      ),
    ToggleOmitted: ($) =>
      $.evolve(savePatch($.props.frameKey, $.model, { omittedOpen: !$.model.omittedOpen })),
    SetPriority: ($, { roleId, priority, fromDesktopShelf }) =>
      $.props.bannerKind === 'retry' && !$.model.retryReconnected
        ? $.evolve({ statusReceipt: offlineWriteBlockedReceipt })
        : $.evolve(
            savePatch(
              $.props.frameKey,
              $.model,
              M.setPriorityModel($.model, roleId, priority, fromDesktopShelf ?? false),
            ),
          ),
    RestoreRole: ($, { roleId }) =>
      $.props.bannerKind === 'retry' && !$.model.retryReconnected
        ? $.evolve({ statusReceipt: offlineWriteBlockedReceipt })
        : $.evolve(savePatch($.props.frameKey, $.model, M.restoreRoleModel($.model, roleId))),
    UpdateDraft: ($, { itemId, value }) => {
      const { [itemId]: _cleared, ...restRefusals } = $.model.refusalById;
      return $.evolve(
        savePatch($.props.frameKey, $.model, {
          draftById: { ...$.model.draftById, [itemId]: value },
          refusalById: restRefusals,
          confirmOverwriteItemId: '',
          confirmOverwriteFactId: '',
        }),
      );
    },
    RequestRewrite: ($, { itemId, initialText, rewriteText }) =>
      $.evolve(
        savePatch(
          $.props.frameKey,
          $.model,
          S.hasDirtyDraft($.model, itemId, initialText)
            ? {
                confirmOverwriteItemId: itemId,
                confirmOverwriteFactId: '',
                focusTarget: `keep-draft-${itemId}`,
                focusSeq: $.model.focusSeq + 1,
              }
            : M.stageRewriteModel($.model, itemId, rewriteText),
        ),
      ),
    ConfirmRewriteOverwrite: ($, { itemId, rewriteText }) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, M.stageRewriteModel($.model, itemId, rewriteText)),
      ),
    CancelOverwrite: ($, { returnTarget }) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          confirmOverwriteItemId: '',
          confirmOverwriteFactId: '',
          focusTarget: returnTarget,
          focusSeq: $.model.focusSeq + 1,
        }),
      ),
    RestoreCitedDraft: ($, { itemId, citedText }) => {
      const { [itemId]: _cleared, ...restRefusals } = $.model.refusalById;
      return $.evolve(
        savePatch($.props.frameKey, $.model, {
          draftById: { ...$.model.draftById, [itemId]: citedText },
          refusalById: restRefusals,
          confirmOverwriteItemId: '',
          confirmOverwriteFactId: '',
          focusTarget: `editor-${itemId}`,
          focusSeq: $.model.focusSeq + 1,
          statusReceipt: 'Restored cited wording into draft. Choose Save to confirm.',
        }),
      );
    },
    CommitDraft: ($, { itemId, fallbackText, label }) => {
      const syncOffline = $.props.bannerKind === 'retry' && !$.model.retryReconnected;
      return $.evolve(
        savePatch(
          $.props.frameKey,
          $.model,
          M.commitDraftModel($.model, itemId, fallbackText, label, syncOffline),
        ),
      );
    },
    DiscardDraft: ($, { itemId }) =>
      $.evolve(savePatch($.props.frameKey, $.model, M.discardDraftModel($.model, itemId))),
    MoveBullet: ($, { roleId, bulletId, delta }) =>
      $.props.bannerKind === 'retry' && !$.model.retryReconnected
        ? $.evolve({ statusReceipt: offlineWriteBlockedReceipt })
        : $.evolve(
            savePatch(
              $.props.frameKey,
              $.model,
              BankOps.moveBulletModel($.model, roleId, bulletId, delta),
            ),
          ),
    AddFactBullet: ($, { roleId, factId }) =>
      $.props.bannerKind === 'retry' && !$.model.retryReconnected
        ? $.evolve({ statusReceipt: offlineWriteBlockedReceipt })
        : $.evolve(
            savePatch(
              $.props.frameKey,
              $.model,
              BankOps.addFactBulletModel($.model, roleId, factId),
            ),
          ),
    RequestReplaceWithFact: ($, { roleId, bulletId, initialText, factId }) =>
      $.evolve(
        savePatch(
          $.props.frameKey,
          $.model,
          S.hasDirtyDraft($.model, bulletId, initialText)
            ? {
                confirmOverwriteItemId: bulletId,
                confirmOverwriteFactId: factId,
                focusTarget: `keep-replace-${factId}`,
                focusSeq: $.model.focusSeq + 1,
              }
            : BankOps.replaceWithFactModel($.model, roleId, bulletId, factId),
        ),
      ),
    ConfirmReplaceWithFact: ($, { roleId, bulletId, factId }) =>
      $.evolve(
        savePatch(
          $.props.frameKey,
          $.model,
          BankOps.replaceWithFactModel($.model, roleId, bulletId, factId),
        ),
      ),
    AskRemoveBullet: ($, { bulletId }) =>
      $.props.bannerKind === 'retry' && !$.model.retryReconnected
        ? $.evolve({ statusReceipt: offlineWriteBlockedReceipt })
        : $.evolve(
            savePatch($.props.frameKey, $.model, {
              confirmRemoveId: bulletId,
              focusTarget: `keep-remove-${bulletId}`,
              focusSeq: $.model.focusSeq + 1,
            }),
          ),
    CancelRemoveBullet: ($, { bulletId }) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          confirmRemoveId: '',
          focusTarget: `ask-remove-${bulletId}`,
          focusSeq: $.model.focusSeq + 1,
        }),
      ),
    ConfirmRemoveBullet: ($, { bulletId }) =>
      $.props.bannerKind === 'retry' && !$.model.retryReconnected
        ? $.evolve({ statusReceipt: offlineWriteBlockedReceipt })
        : $.evolve(
            savePatch(
              $.props.frameKey,
              $.model,
              BankOps.confirmRemoveBulletModel($.model, bulletId),
            ),
          ),
    AskRegenerate: ($) =>
      $.props.bannerKind === 'retry' && !$.model.retryReconnected
        ? $.evolve({ statusReceipt: offlineWriteBlockedReceipt })
        : $.evolve(
            savePatch($.props.frameKey, $.model, {
              confirmRegenerate: true,
              focusTarget: 'keep-regenerate',
              focusSeq: $.model.focusSeq + 1,
            }),
          ),
    CancelRegenerate: ($) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          confirmRegenerate: false,
          focusTarget: 'ask-regenerate',
          focusSeq: $.model.focusSeq + 1,
        }),
      ),
    ConfirmRegenerate: ($) =>
      $.props.bannerKind === 'retry' && !$.model.retryReconnected
        ? $.evolve({ statusReceipt: offlineWriteBlockedReceipt })
        : $.evolve(
            savePatch($.props.frameKey, $.model, {
              confirmRegenerate: false,
              moreActionsOpen: false,
              regenPhase: 'verifying',
              regenSnapshot: M.buildRegenSnapshot($.model),
              confirmOverwriteItemId: '',
              confirmOverwriteFactId: '',
              focusTarget: 'cancel-regeneration',
              focusSeq: $.model.focusSeq + 1,
              statusReceipt:
                'Demo preview: verifying fresh draft — confirmed lines stay live until you review and apply.',
            }),
          ),
    CompleteRegenVerification: ($) =>
      $.model.regenPhase === 'verifying'
        ? $.evolve(
            savePatch($.props.frameKey, $.model, {
              regenPhase: 'ready',
              statusReceipt:
                'Demo preview (simulated): fresh draft previewed against bank facts. No Pangram call was made. Review proposed lines below before applying.',
            }),
          )
        : $.model,
    ApplyVerifiedRegeneration: ($) =>
      $.model.regenPhase !== 'ready' ||
      ($.props.bannerKind === 'retry' && !$.model.retryReconnected)
        ? $.model
        : $.evolve(savePatch($.props.frameKey, $.model, M.applyVerifiedRegenModel($.model))),
    CancelQueuedRegeneration: ($) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          regenPhase: 'idle',
          regenSnapshot: [],
          focusTarget: 'more-actions-toggle',
          focusSeq: $.model.focusSeq + 1,
          statusReceipt: 'Canceled regeneration. Confirmed resume lines stayed live.',
        }),
      ),
    SetDrawerThreshold: ($, { threshold }) => $.evolve({ drawerCloseThreshold: threshold }),
    RetrySync: ($) =>
      $.evolve(
        savePatch($.props.frameKey, $.model, {
          retryReconnected: true,
          focusTarget: 'status-receipt',
          focusSeq: $.model.focusSeq + 1,
          statusReceipt:
            'Demo preview: refreshed your resume — confirmed lines are up to date. Save any open draft when ready.',
        }),
      ),
    DemoReceipt: ($, { note }) =>
      $.evolve(savePatch($.props.frameKey, $.model, { statusReceipt: note })),
  },
  view: (h, model) => {
    const { frameKey, direction, desktop, bannerKind = 'none' } = h.props;
    const aiOffline = bannerKind === 'offline';
    const syncOffline = bannerKind === 'retry' && !model.retryReconnected;
    const bannerNode = DirA.renderOperationalBanner(h, model, bannerKind);
    if (direction === 'a') {
      return DirA.renderDirectionA(h, frameKey, model, desktop, aiOffline, syncOffline, bannerNode);
    }
    if (direction === 'b') {
      return renderDirectionB(h, frameKey, model, desktop, aiOffline, syncOffline, bannerNode);
    }
    return renderDirectionC(h, frameKey, model, desktop, aiOffline, syncOffline, bannerNode);
  },
});
