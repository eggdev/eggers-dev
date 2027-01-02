import { button } from '@repo/design-system/ui/web/button';
import { label as uiLabel } from '@repo/design-system/ui/web/label';
import { select } from '@repo/design-system/ui/web/select';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Circle, CircleCheck, Plus } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as M from '@/src/proposals/resume-workbench-model';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Shared from '@/src/proposals/resume-workbench-shared';

const { FrameMessage } = S;
type H = S.H;
type Model = S.Model;

const roleCountLabel = (role: Data.SampleRole) => `${role.employer} (${role.unusedFacts.length})`;

export function focusedShelfRole(
  model: Model,
  roles: ReadonlyArray<Data.SampleRole>,
): Data.SampleRole | undefined {
  return roles.find((r) => r.id === model.activeRoleId) ?? roles[0];
}

export function renderSelectedComparisonBlock(
  h: H,
  model: Model,
  focused: Data.SampleRole,
  fromDesktopShelf = false,
) {
  const selectedInRole = focused.bullets.find((b) => b.id === model.selectedItemId);
  if (!selectedInRole) {
    return null;
  }
  const staged = M.stagedCandidateOf(model, focused.id, selectedInRole.id);
  const projectTitle = staged ? staged.projectTitle : selectedInRole.projectTitle;
  const block = h.div
    .attrs({
      role: 'region',
      'aria-label': `Current bullet for comparison (${projectTitle})`,
      ...(fromDesktopShelf ? { tabindex: '-1' } : {}),
    })
    .class(
      'grid min-w-0 max-w-full gap-1.5 rounded-surface border border-line bg-bg p-2.5 wrap-anywhere',
    )
    .children(
      h.div.class('flex flex-wrap items-center justify-between gap-2').children(
        Typography.muted(h).children(
          S.hasDirtyDraft(model, selectedInRole.id, selectedInRole.text)
            ? `Comparing unsaved draft (${projectTitle})`
            : `Comparing open bullet (${projectTitle})`,
        ),
        fromDesktopShelf &&
          button(h, {
            variant: 'ghost',
            label: 'Return to draft',
            onPress: FrameMessage.ReturnToDraftEditor({ itemId: selectedInRole.id }),
          }),
      ),
      text(h).children(S.draftTextOf(model, selectedInRole.id, selectedInRole.text)),
    );
  return fromDesktopShelf
    ? block.onMount(Focus.target(model, `shelf-comparison-${selectedInRole.id}`))
    : block;
}

function renderShelfStatusNote(
  h: H,
  focused: Data.SampleRole,
  model: Model,
  omitted: boolean,
  fromDesktopShelf: boolean,
  syncOffline: boolean,
) {
  if (omitted) {
    if (fromDesktopShelf) {
      return Typography.muted(h).children(
        'This role is omitted from the resume. Choose a priority above or restore it from Omitted from resume in the left column before inserting or swapping bank facts.',
      );
    }
    return h.div.class('grid justify-items-start gap-2').children(
      Typography.muted(h).children(
        'This role is omitted from the resume. Restore its previous priority before inserting or swapping bank facts.',
      ),
      button(h, {
        variant: 'outline',
        disabled: syncOffline,
        label: `Restore ${focused.employer} (${Data.priorityBadgeLabel[S.restorePriorityFor(model, focused.id)]})`,
        onPress: FrameMessage.RestoreRole({ roleId: focused.id }),
      }),
    );
  }
  if (focused.unusedFacts.length === 0) {
    return Typography.muted(h).children(
      'All bank facts for this role are on the resume. Switch roles above to inspect other evidence.',
    );
  }
  if (fromDesktopShelf) {
    return Typography.muted(h)
      .class('tabular-nums')
      .children(
        `${S.pluralCount(focused.unusedFacts.length, 'unused bank fact')} ready for ${focused.employer}`,
      );
  }
  return null;
}

export function renderBankShelfBody(
  h: H,
  frameKey: string,
  model: Model,
  roles: ReadonlyArray<Data.SampleRole>,
  focusTabOnRestore = false,
  fromDesktopShelf = false,
  showInlineComparison = true,
  syncOffline = false,
) {
  const focused = focusedShelfRole(model, roles);
  if (!focused) {
    return null;
  }
  const omitted = focused.priority === 'omit';
  const selectedInRole = focused.bullets.find((b) => b.id === model.selectedItemId);
  const stagedFactId = selectedInRole ? model.stagedSwapByBulletId[selectedInRole.id] : undefined;
  const roleSelectId = `${frameKey}-role-sel`;

  return h.div.class('grid min-w-0 max-w-full content-start gap-2.5 wrap-anywhere').children(
    fromDesktopShelf
      ? h.div.class('grid gap-2.5').children(
          h.div.class('flex flex-wrap gap-2').children(
            ...roles.map((role) => {
              const selected = role.id === focused.id;
              const tabBtn = button(h, {
                variant: selected ? 'outline' : 'secondary',
                icon: selected ? CircleCheck : Circle,
                className: 'tabular-nums',
                label: roleCountLabel(role),
                onPress: FrameMessage.FocusRole({ roleId: role.id }),
              })
                .key(`${frameKey}-tab-${role.id}`)
                .attr('aria-pressed', selected ? 'true' : 'false');
              return focusTabOnRestore
                ? tabBtn.onMount(
                    Focus.target(
                      model,
                      `restored-role-${role.id}`,
                      `shelf-role-switcher-${role.id}`,
                    ),
                  )
                : tabBtn;
            }),
          ),
          Shared.directPriorityPicker(
            h,
            `${frameKey}-shelf`,
            focused,
            focused.priority,
            true,
            false,
            model,
            true,
            syncOffline,
          ),
        )
      : h.div.class('grid grid-cols-2 items-start gap-2').children(
          select(h, {
            key: roleSelectId,
            id: roleSelectId,
            items: roles.map((r) => ({ value: r.id, label: roleCountLabel(r) })),
            value: focused.id,
            onValueChange: (roleId) => FrameMessage.FocusRole({ roleId }),
            view: (p) =>
              h.div
                .class('grid gap-1')
                .children(
                  uiLabel(h, { htmlFor: roleSelectId }).children('Role'),
                  p
                    .trigger({ className: 'min-h-control w-full tabular-nums' }, p.value())
                    .onMount(Focus.target(model, `shelf-role-switcher-${focused.id}`)),
                  p.content(
                    {},
                    ...roles.map((r) =>
                      p.item({ value: r.id, className: 'tabular-nums' }, roleCountLabel(r)),
                    ),
                  ),
                ),
          }),
          Shared.directPriorityPicker(
            h,
            `${frameKey}-shelf`,
            focused,
            focused.priority,
            true,
            model.phoneSheetRoleId !== '',
            model,
            false,
            syncOffline,
            'Role priority',
          ),
        ),
    showInlineComparison && renderSelectedComparisonBlock(h, model, focused, fromDesktopShelf),
    renderShelfStatusNote(h, focused, model, omitted, fromDesktopShelf, syncOffline),
    ...focused.unusedFacts.map((fact) => {
      const confirmingFactReplace =
        selectedInRole !== undefined &&
        model.confirmOverwriteItemId === selectedInRole.id &&
        model.confirmOverwriteFactId === fact.id;
      return Shared.unusedFactCard(h, {
        key: `${frameKey}-shelf-${fact.id}`,
        citationKey: `${frameKey}-shelf-cite-${fact.id}`,
        className: 'grid justify-items-start gap-2 border-t border-line pt-3',
        model,
        role: focused,
        fact,
        actions:
          confirmingFactReplace && selectedInRole !== undefined
            ? Shared.confirmActionRow(h, model, {
                className: 'grid w-full gap-2 rounded-surface border border-line bg-bg p-3',
                prompt: `Replace your unsaved draft with Fact ${fact.factNumber}?`,
                tabularPrompt: true,
                confirmVariant: 'secondary',
                confirmLabel: `Confirm Fact ${fact.factNumber} replacement`,
                onConfirm: FrameMessage.ConfirmReplaceWithFact({
                  roleId: focused.id,
                  bulletId: selectedInRole.id,
                  factId: fact.id,
                }),
                cancelLabel: 'Keep my draft',
                onCancel: FrameMessage.CancelOverwrite({ returnTarget: `replace-btn-${fact.id}` }),
                cancelFocusTarget: `keep-replace-${fact.id}`,
              })
            : h.div.class('flex flex-wrap items-center gap-2').children(
                button(h, {
                  variant: 'outline',
                  icon: Plus,
                  disabled: omitted || syncOffline,
                  label: `Insert Fact ${fact.factNumber}`,
                  onPress: FrameMessage.AddFactBullet({ roleId: focused.id, factId: fact.id }),
                }).onMount(Focus.target(model, `insert-fact-${fact.id}`)),
                selectedInRole &&
                  button(h, {
                    variant: 'secondary',
                    disabled: omitted || stagedFactId === fact.id,
                    label:
                      stagedFactId === fact.id
                        ? `Fact ${fact.factNumber} staged in draft`
                        : `Replace open bullet with Fact ${fact.factNumber}`,
                    onPress: FrameMessage.RequestReplaceWithFact({
                      roleId: focused.id,
                      bulletId: selectedInRole.id,
                      initialText: selectedInRole.text,
                      factId: fact.id,
                    }),
                  }).onMount(Focus.target(model, `replace-btn-${fact.id}`)),
              ),
      });
    }),
  );
}

export function renderBankShelf(
  h: H,
  frameKey: string,
  model: Model,
  roles: ReadonlyArray<Data.SampleRole>,
  syncOffline = false,
) {
  const focused = focusedShelfRole(model, roles);
  if (!focused) {
    return null;
  }
  return h.aside
    .attrs({ 'aria-label': `Bank evidence for ${focused.employer}` })
    .class(
      'grid min-w-0 max-w-full content-start gap-3 rounded-surface border border-line bg-surface p-4 wrap-anywhere',
    )
    .children(
      Shared.sectionTitle(h, 'Role & bank evidence'),
      renderBankShelfBody(h, frameKey, model, roles, true, true, true, syncOffline),
    );
}
