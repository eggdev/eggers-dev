import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import { PenLine, X } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as Editors from '@/src/proposals/resume-workbench-editors';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Shared from '@/src/proposals/resume-workbench-shared';

const { FrameMessage } = S;
type H = S.H;
type Model = S.Model;

export function summaryBlock(
  h: H,
  frameKey: string,
  model: Model,
  desktop: boolean,
  aiOffline = false,
) {
  const itemId = Data.summaryItemId;
  const confirmed = S.confirmedTextOf(model, itemId, Data.sampleHeader.summary);
  const dirty = S.hasDirtyDraft(model, itemId, Data.sampleHeader.summary);
  const refusal = model.refusalById[itemId];
  const askingRewriteOverwrite =
    model.confirmOverwriteItemId === itemId && model.confirmOverwriteFactId === '';

  if (model.selectedItemId !== itemId) {
    return h.div.class('grid min-w-0 gap-2 wrap-anywhere').children(
      h.div.class('flex flex-wrap items-center justify-between gap-2').children(
        Typography.h4(h).children('Summary'),
        h.div.class('flex flex-wrap items-center gap-2').children(
          dirty && badge(h, { variant: 'warning', label: 'Unsaved draft' }),
          button(h, {
            variant: 'outline',
            label: dirty ? 'Resume summary draft' : 'Edit summary',
            onPress: FrameMessage.OpenEditor({ itemId, roleId: '' }),
          }).onMount(
            Focus.focusTargetMount({
              active: model.focusTarget === `trigger-${itemId}`,
              seq: model.focusSeq,
            }),
          ),
        ),
      ),
      text(h).children(confirmed),
      h.div
        .class('flex flex-wrap items-center gap-x-3 gap-y-1')
        .children(
          Shared.sourceCitation(
            h,
            `${frameKey}-cite-summary`,
            Data.sampleHeader.summarySource,
            Data.sampleHeader.summarySourceLabel,
            { returnTarget: '', model },
          ),
        ),
    );
  }
  const draft = S.draftTextOf(model, itemId, Data.sampleHeader.summary);
  const rows = Math.max(3, Math.ceil(draft.length / (desktop ? 52 : 27)) + 1);
  const fieldId = `${frameKey}-summary-ta`;
  return h.div
    .key(`${frameKey}-summary-editor`)
    .class(
      'grid min-w-0 max-w-full gap-3 rounded-surface border border-line-strong bg-surface p-3 wrap-anywhere',
    )
    .children(
      Editors.refusalAlertRow(h, fieldId, refusal),
      Editors.draftFieldSlot(h, model, {
        fieldId,
        itemId,
        label: 'Edit summary draft',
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
        .children(
          Shared.sourceCitation(
            h,
            `${frameKey}-cite-summary-edit`,
            Data.sampleHeader.summarySource,
            Data.sampleHeader.summarySourceLabel,
            { returnTarget: `editor-${itemId}`, model },
          ),
        ),
      askingRewriteOverwrite &&
        h.div
          .key(`${fieldId}-confirm-rewrite`)
          .children(Editors.rewriteConfirmRow(h, model, itemId, Data.sampleHeader.summaryRewrite)),
      h.div
        .key(`${fieldId}-actions`)
        .class('flex flex-wrap items-center justify-between gap-2')
        .children(
          h.div.class('flex flex-wrap items-center gap-2').children(
            button(h, {
              variant: 'secondary',
              label: 'Save summary',
              onPress: FrameMessage.CommitDraft({
                itemId,
                fallbackText: Data.sampleHeader.summary,
                label: 'summary',
              }),
            }),
            button(h, {
              variant: 'outline',
              icon: PenLine,
              disabled: aiOffline,
              label: 'Rewrite into draft',
              onPress: FrameMessage.RequestRewrite({
                itemId,
                initialText: Data.sampleHeader.summary,
                rewriteText: Data.sampleHeader.summaryRewrite,
              }),
            }).onMount(
              Focus.focusTargetMount({
                active: model.focusTarget === `rewrite-${itemId}`,
                seq: model.focusSeq,
              }),
            ),
            refusal !== undefined &&
              button(h, {
                variant: 'outline',
                label: 'Restore cited wording',
                onPress: FrameMessage.RestoreCitedDraft({
                  itemId,
                  citedText: Data.sampleHeader.summarySource.excerpt,
                }),
              }),
            dirty &&
              button(h, {
                variant: 'ghost',
                label: 'Discard draft',
                onPress: FrameMessage.DiscardDraft({ itemId }),
              }),
          ),
          button(h, {
            variant: 'ghost',
            icon: X,
            label: 'Close editor',
            onPress: FrameMessage.CloseEditor(),
          }),
        ),
    );
}
