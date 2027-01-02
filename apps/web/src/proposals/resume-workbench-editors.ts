import * as TextAreaOpts from '@repo/design-system/ui/text-area-options';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { field } from '@repo/design-system/ui/web/field';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Resume from '@repo/jobs/contract/resume';
import type { View } from 'effect/ui';
import { ArrowDown, ArrowUp, CircleAlert, PenLine, Trash2, X } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as M from '@/src/proposals/resume-workbench-model';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Shared from '@/src/proposals/resume-workbench-shared';

const { FrameMessage } = S;
type H = S.H;
type Model = S.Model;
type FrameView = View.Input<typeof FrameMessage.Type>;

function refusalAlertRow(h: H, fieldId: string, refusal: string | undefined) {
  return (
    refusal !== undefined &&
    h.div.key(`${fieldId}-alert`).children(
      Alert.alert(h, {
        variant: 'destructive',
        icon: CircleAlert,
        title: 'Draft kept off public resume',
        description:
          'Your confirmed public line stayed live. Fix or restore the draft below before saving.',
      }),
    )
  );
}

function draftFieldSlot(
  h: H,
  model: Model,
  opts: {
    readonly fieldId: string;
    readonly itemId: string;
    readonly label: string;
    readonly draft: string;
    readonly rows: number;
    readonly refusal: string | undefined;
  },
) {
  const { fieldId, itemId, label, draft, rows, refusal } = opts;
  return h.div
    .key(`${fieldId}-field-slot`)
    .class('min-w-0 max-w-full')
    .children(
      field(h, {
        className: 'min-w-0 max-w-full',
        label,
        htmlFor: fieldId,
        count: TextAreaOpts.textAreaCount(draft, Resume.resumeLimits.line),
        error: refusal,
        children: textarea(h)
          .attrs({ id: fieldId, rows: String(rows), maxlength: String(Resume.resumeLimits.line) })
          .value(draft)
          .on('input', ({ value }) => FrameMessage.UpdateDraft({ itemId, value }))
          .onMount(Focus.target(model, `editor-${itemId}`)),
      }),
    );
}

function rewriteConfirmRow(h: H, model: Model, itemId: string, rewriteText: string) {
  return Shared.confirmActionRow(h, model, {
    className:
      'flex flex-wrap items-center justify-between gap-2 rounded-surface border border-line bg-bg p-3',
    prompt: 'Replace your unsaved draft with a fresh rewrite from the cited source?',
    confirmVariant: 'secondary',
    confirmLabel: 'Replace draft with rewrite',
    onConfirm: FrameMessage.ConfirmRewriteOverwrite({ itemId, rewriteText }),
    cancelLabel: 'Keep my draft',
    onCancel: FrameMessage.CancelOverwrite({ returnTarget: `rewrite-${itemId}` }),
    cancelFocusTarget: `keep-draft-${itemId}`,
  });
}

export function draftEditorCard(
  h: H,
  model: Model,
  opts: {
    readonly editorKey: string;
    readonly fieldId: string;
    readonly itemId: string;
    readonly fieldLabel: string;
    readonly fallbackText: string;
    readonly desktop: boolean;
    readonly aiOffline: boolean;
    readonly citationRow: FrameView;
    readonly saveLabel: string;
    readonly commitLabel: string;
    readonly rewriteText: string;
    readonly restoreLabel: string;
    readonly citedText: string;
    readonly extraBeforeRestore?: FrameView;
    readonly extraAfterRestore?: FrameView;
    readonly footerRow?: FrameView;
  },
) {
  const {
    editorKey,
    fieldId,
    itemId,
    fieldLabel,
    fallbackText,
    desktop,
    aiOffline,
    citationRow,
    saveLabel,
    commitLabel,
    rewriteText,
    restoreLabel,
    citedText,
    extraBeforeRestore,
    extraAfterRestore,
    footerRow,
  } = opts;
  const confirmed = S.confirmedTextOf(model, itemId, fallbackText);
  const draft = S.draftTextOf(model, itemId, fallbackText);
  const dirty = S.hasDirtyDraft(model, itemId, fallbackText);
  const refusal = model.refusalById[itemId];
  const rows = Math.max(3, Math.ceil(draft.length / (desktop ? 52 : 27)) + 1);
  const askingRewriteOverwrite =
    model.confirmOverwriteItemId === itemId && model.confirmOverwriteFactId === '';

  return h.div
    .key(editorKey)
    .class(
      'grid min-w-0 max-w-full gap-3 rounded-surface border border-line-strong bg-surface p-3 wrap-anywhere',
    )
    .children(
      refusalAlertRow(h, fieldId, refusal),
      draftFieldSlot(h, model, { fieldId, itemId, label: fieldLabel, draft, rows, refusal }),
      dirty &&
        Typography.muted(h)
          .key(`${fieldId}-live`)
          .children(`Still live on public resume: “${confirmed}”`),
      citationRow,
      askingRewriteOverwrite &&
        h.div
          .key(`${fieldId}-confirm-rewrite`)
          .children(rewriteConfirmRow(h, model, itemId, rewriteText)),
      h.div
        .key(`${fieldId}-actions`)
        .class('flex flex-wrap items-center justify-between gap-2')
        .children(
          h.div.class('flex flex-wrap items-center gap-2').children(
            button(h, {
              variant: 'secondary',
              label: saveLabel,
              onPress: FrameMessage.CommitDraft({ itemId, fallbackText, label: commitLabel }),
            }),
            button(h, {
              variant: 'outline',
              icon: PenLine,
              disabled: aiOffline,
              label: 'Rewrite into draft',
              onPress: FrameMessage.RequestRewrite({
                itemId,
                initialText: fallbackText,
                rewriteText,
              }),
            }).onMount(Focus.target(model, `rewrite-${itemId}`)),
            extraBeforeRestore,
            refusal !== undefined &&
              button(h, {
                variant: 'outline',
                label: restoreLabel,
                onPress: FrameMessage.RestoreCitedDraft({ itemId, citedText }),
              }),
            extraAfterRestore,
          ),
          button(h, {
            variant: 'ghost',
            icon: X,
            label: 'Close editor',
            onPress: FrameMessage.CloseEditor(),
          }),
        ),
      footerRow,
    );
}

export function inlineBulletEditor(
  h: H,
  frameKey: string,
  model: Model,
  role: Data.SampleRole,
  bullet: Data.SampleBullet,
  index: number,
  totalInRole: number,
  desktop: boolean,
  aiOffline = false,
  syncOffline = false,
) {
  const dirty = S.hasDirtyDraft(model, bullet.id, bullet.text);
  const staged = M.stagedCandidateOf(model, role.id, bullet.id);
  const activeProjectTitle = staged ? staged.projectTitle : bullet.projectTitle;
  const activeFactNumber = staged ? staged.factNumber : bullet.factNumber;
  const activeFactText = staged ? staged.text : bullet.factText;
  const activeRewriteText = staged ? staged.text : bullet.rewriteText;
  const activeCitation = staged
    ? Data.citationForCandidate(role, staged, bullet.id)
    : Data.citationForBullet(role, bullet, bullet.id);
  const fieldId = `${frameKey}-ta-${bullet.id}`;
  const moveButton = (delta: -1 | 1) =>
    button(h, {
      variant: 'ghost',
      icon: delta < 0 ? ArrowUp : ArrowDown,
      disabled: syncOffline || (delta < 0 ? index === 0 : index >= totalInRole - 1),
      label: delta < 0 ? 'Move up' : 'Move down',
      onPress: FrameMessage.MoveBullet({ roleId: bullet.roleId, bulletId: bullet.id, delta }),
    }).onMount(Focus.target(model, `${delta < 0 ? 'move-up' : 'move-down'}-${bullet.id}`));

  return draftEditorCard(h, model, {
    editorKey: `${frameKey}-edit-${bullet.id}`,
    fieldId,
    itemId: bullet.id,
    fieldLabel: `Edit bullet draft (${activeProjectTitle})`,
    fallbackText: bullet.text,
    desktop,
    aiOffline,
    citationRow: h.div
      .key(`${fieldId}-cite`)
      .class('flex flex-wrap items-center gap-x-3 gap-y-1')
      .children(
        Typography.muted(h).class('tabular-nums').children(activeFactText),
        Shared.sourceCitation(
          h,
          `${frameKey}-cite-edit-${bullet.id}`,
          activeCitation,
          `Inspect Fact ${activeFactNumber} source`,
          { returnTarget: `editor-${bullet.id}`, model },
        ),
      ),
    saveLabel: 'Save bullet',
    commitLabel: `Fact ${activeFactNumber} bullet`,
    rewriteText: activeRewriteText,
    restoreLabel: `Use Fact ${activeFactNumber} wording`,
    citedText: activeFactText,
    extraBeforeRestore:
      frameKey === 'b-desktop' &&
      button(h, {
        variant: 'outline',
        label: 'Review bank evidence',
        onPress: FrameMessage.FocusShelfEvidence({ roleId: role.id, bulletId: bullet.id }),
      }),
    extraAfterRestore: [moveButton(-1), moveButton(1)],
    footerRow: h.div
      .key(`${fieldId}-remove-row`)
      .class('grid gap-2 border-t border-line pt-2')
      .children(
        model.confirmRemoveId === bullet.id
          ? Shared.confirmActionRow(h, model, {
              className: 'flex flex-wrap items-center justify-between gap-2',
              prompt: `Remove from resume? Fact ${bullet.factNumber} stays intact in your bank and returns to unused facts.`,
              tabularPrompt: true,
              confirmVariant: 'destructive',
              confirmLabel: 'Confirm remove',
              onConfirm: FrameMessage.ConfirmRemoveBullet({ bulletId: bullet.id }),
              cancelLabel: 'Keep bullet',
              onCancel: FrameMessage.CancelRemoveBullet({ bulletId: bullet.id }),
              cancelFocusTarget: `keep-remove-${bullet.id}`,
            })
          : h.div.class('flex flex-wrap items-center justify-between gap-2').children(
              dirty
                ? button(h, {
                    variant: 'ghost',
                    label: 'Discard unsaved draft',
                    onPress: FrameMessage.DiscardDraft({ itemId: bullet.id }),
                  })
                : h.span,
              button(h, {
                variant: 'ghost',
                icon: Trash2,
                disabled: syncOffline,
                label: 'Remove from resume',
                onPress: FrameMessage.AskRemoveBullet({ bulletId: bullet.id }),
              }).onMount(Focus.target(model, `ask-remove-${bullet.id}`)),
            ),
      ),
  });
}
