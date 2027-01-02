import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { text } from '@repo/design-system/ui/web/text';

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
  const header = Data.sampleHeader;
  const confirmed = S.confirmedTextOf(model, itemId, header.summary);
  const dirty = S.hasDirtyDraft(model, itemId, header.summary);

  if (model.selectedItemId !== itemId) {
    return h.div.class('grid min-w-0 gap-3 wrap-anywhere').children(
      h.div.class('flex flex-wrap items-center justify-between gap-x-3 gap-y-4').children(
        Shared.sectionTitle(h, 'Summary'),
        h.div.class('flex flex-wrap items-center gap-x-3 gap-y-2').children(
          dirty && badge(h, { variant: 'warning', label: 'Unsaved draft' }),
          button(h, {
            variant: 'outline',
            label: dirty ? 'Resume summary draft' : 'Edit summary',
            onPress: FrameMessage.OpenEditor({ itemId, roleId: '' }),
          }).onMount(Focus.target(model, `trigger-${itemId}`)),
        ),
      ),
      text(h).children(confirmed),
      h.div
        .class('flex flex-wrap items-center gap-x-3 gap-y-2')
        .children(
          Shared.sourceCitation(
            h,
            `${frameKey}-cite-summary`,
            header.summarySource,
            header.summarySourceLabel,
            { returnTarget: '', model },
          ),
        ),
    );
  }

  const fieldId = `${frameKey}-summary-ta`;
  return Editors.draftEditorCard(h, model, {
    editorKey: `${frameKey}-summary-editor`,
    fieldId,
    itemId,
    fieldLabel: 'Edit summary draft',
    fallbackText: header.summary,
    desktop,
    aiOffline,
    citationRow: h.div
      .key(`${fieldId}-cite`)
      .class('pb-1')
      .children(
        Shared.sourceCitation(
          h,
          `${frameKey}-cite-summary-edit`,
          header.summarySource,
          header.summarySourceLabel,
          { returnTarget: `editor-${itemId}`, model },
        ),
      ),
    saveLabel: 'Save summary',
    commitLabel: 'summary',
    rewriteText: header.summaryRewrite,
    restoreLabel: 'Restore cited wording',
    citedText: header.summarySource.excerpt,
    extraAfterRestore:
      dirty &&
      button(h, {
        variant: 'ghost',
        label: 'Discard draft',
        onPress: FrameMessage.DiscardDraft({ itemId }),
      }),
  });
}
