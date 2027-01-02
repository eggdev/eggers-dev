import * as TextAreaOpts from '@repo/design-system/ui/text-area-options';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { field } from '@repo/design-system/ui/web/field';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Resume from '@repo/jobs/contract/resume';
import { ArrowDown, ArrowUp, CircleAlert, PenLine, Trash2, X } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as M from '@/src/proposals/resume-workbench-model';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Shared from '@/src/proposals/resume-workbench-shared';

const { FrameMessage } = S;
type H = S.H;
type Model = S.Model;

export function refusalAlertRow(h: H, fieldId: string, refusal: string | undefined) {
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

export function draftFieldSlot(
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
          .onMount(
            Focus.focusTargetMount({
              active: model.focusTarget === `editor-${itemId}`,
              seq: model.focusSeq,
            }),
          ),
      }),
    );
}

export function rewriteConfirmRow(h: H, model: Model, itemId: string, rewriteText: string) {
  return h.div
    .class(
      'flex flex-wrap items-center justify-between gap-2 rounded-surface border border-line bg-bg p-3',
    )
    .children(
      Typography.muted(h).children(
        'Replace your unsaved draft with a fresh rewrite from the cited source?',
      ),
      h.div.class('flex flex-wrap items-center gap-2').children(
        button(h, {
          variant: 'secondary',
          label: 'Replace draft with rewrite',
          onPress: FrameMessage.ConfirmRewriteOverwrite({ itemId, rewriteText }),
        }),
        button(h, {
          variant: 'outline',
          label: 'Keep my draft',
          onPress: FrameMessage.CancelOverwrite({ returnTarget: `rewrite-${itemId}` }),
        }).onMount(
          Focus.focusTargetMount({
            active: model.focusTarget === `keep-draft-${itemId}`,
            seq: model.focusSeq,
          }),
        ),
      ),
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
  const confirmed = S.confirmedTextOf(model, bullet.id, bullet.text);
  const draft = S.draftTextOf(model, bullet.id, bullet.text);
  const dirty = S.hasDirtyDraft(model, bullet.id, bullet.text);
  const staged = M.stagedCandidateOf(model, role.id, bullet.id);
  const activeProjectTitle = staged ? staged.projectTitle : bullet.projectTitle;
  const activeFactNumber = staged ? staged.factNumber : bullet.factNumber;
  const activeFactText = staged ? staged.text : bullet.factText;
  const activeRewriteText = staged ? staged.text : bullet.rewriteText;
  const activeCitation = staged
    ? Data.citationForCandidate(role, staged, bullet.id)
    : Data.citationForBullet(role, bullet, bullet.id);
  const refusal = model.refusalById[bullet.id];
  const rows = Math.max(3, Math.ceil(draft.length / (desktop ? 52 : 27)) + 1);
  const fieldId = `${frameKey}-ta-${bullet.id}`;
  const confirmingRemove = model.confirmRemoveId === bullet.id;
  const askingRewriteOverwrite =
    model.confirmOverwriteItemId === bullet.id && model.confirmOverwriteFactId === '';

  return h.div
    .key(`${frameKey}-edit-${bullet.id}`)
    .class(
      'grid min-w-0 max-w-full gap-3 rounded-surface border border-line-strong bg-surface p-3 wrap-anywhere',
    )
    .children(
      refusalAlertRow(h, fieldId, refusal),
      draftFieldSlot(h, model, {
        fieldId,
        itemId: bullet.id,
        label: `Edit bullet draft (${activeProjectTitle})`,
        draft,
        rows,
        refusal,
      }),
      dirty &&
        Typography.muted(h)
          .key(`${fieldId}-live`)
          .children(`Still live on public resume: “${confirmed}”`),
      h.div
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
      askingRewriteOverwrite &&
        h.div
          .key(`${fieldId}-confirm-rewrite`)
          .children(rewriteConfirmRow(h, model, bullet.id, activeRewriteText)),
      h.div
        .key(`${fieldId}-actions`)
        .class('flex flex-wrap items-center justify-between gap-2')
        .children(
          h.div.class('flex flex-wrap items-center gap-2').children(
            button(h, {
              variant: 'secondary',
              label: 'Save bullet',
              onPress: FrameMessage.CommitDraft({
                itemId: bullet.id,
                fallbackText: bullet.text,
                label: `Fact ${activeFactNumber} bullet`,
              }),
            }),
            button(h, {
              variant: 'outline',
              icon: PenLine,
              disabled: aiOffline,
              label: 'Rewrite into draft',
              onPress: FrameMessage.RequestRewrite({
                itemId: bullet.id,
                initialText: bullet.text,
                rewriteText: activeRewriteText,
              }),
            }).onMount(
              Focus.focusTargetMount({
                active: model.focusTarget === `rewrite-${bullet.id}`,
                seq: model.focusSeq,
              }),
            ),
            frameKey === 'b-desktop' &&
              button(h, {
                variant: 'outline',
                label: 'Review bank evidence',
                onPress: FrameMessage.FocusShelfEvidence({
                  roleId: role.id,
                  bulletId: bullet.id,
                }),
              }),
            refusal !== undefined &&
              button(h, {
                variant: 'outline',
                label: `Use Fact ${activeFactNumber} wording`,
                onPress: FrameMessage.RestoreCitedDraft({
                  itemId: bullet.id,
                  citedText: activeFactText,
                }),
              }),
            button(h, {
              variant: 'ghost',
              icon: ArrowUp,
              disabled: syncOffline || index === 0,
              label: 'Move up',
              onPress: FrameMessage.MoveBullet({
                roleId: bullet.roleId,
                bulletId: bullet.id,
                delta: -1,
              }),
            }).onMount(
              Focus.focusTargetMount({
                active: model.focusTarget === `move-up-${bullet.id}`,
                seq: model.focusSeq,
              }),
            ),
            button(h, {
              variant: 'ghost',
              icon: ArrowDown,
              disabled: syncOffline || index >= totalInRole - 1,
              label: 'Move down',
              onPress: FrameMessage.MoveBullet({
                roleId: bullet.roleId,
                bulletId: bullet.id,
                delta: 1,
              }),
            }).onMount(
              Focus.focusTargetMount({
                active: model.focusTarget === `move-down-${bullet.id}`,
                seq: model.focusSeq,
              }),
            ),
          ),
          button(h, {
            variant: 'ghost',
            icon: X,
            label: 'Close editor',
            onPress: FrameMessage.CloseEditor(),
          }),
        ),
      h.div
        .key(`${fieldId}-remove-row`)
        .class('grid gap-2 border-t border-line pt-2')
        .children(
          confirmingRemove
            ? h.div.class('flex flex-wrap items-center justify-between gap-2').children(
                Typography.muted(h)
                  .class('tabular-nums')
                  .children(
                    `Remove from resume? Fact ${bullet.factNumber} stays intact in your bank and returns to unused facts.`,
                  ),
                h.div.class('flex flex-wrap items-center gap-2').children(
                  button(h, {
                    variant: 'destructive',
                    label: 'Confirm remove',
                    onPress: FrameMessage.ConfirmRemoveBullet({ bulletId: bullet.id }),
                  }),
                  button(h, {
                    variant: 'outline',
                    label: 'Keep bullet',
                    onPress: FrameMessage.CancelRemoveBullet({ bulletId: bullet.id }),
                  }).onMount(
                    Focus.focusTargetMount({
                      active: model.focusTarget === `keep-remove-${bullet.id}`,
                      seq: model.focusSeq,
                    }),
                  ),
                ),
              )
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
                }).onMount(
                  Focus.focusTargetMount({
                    active: model.focusTarget === `ask-remove-${bullet.id}`,
                    seq: model.focusSeq,
                  }),
                ),
              ),
        ),
    );
}
