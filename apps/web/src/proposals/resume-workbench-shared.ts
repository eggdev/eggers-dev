import { button } from '@repo/design-system/ui/web/button';
import { label as uiLabel } from '@repo/design-system/ui/web/label';
import { popover } from '@repo/design-system/ui/web/popover';
import { select } from '@repo/design-system/ui/web/select';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import type { View } from 'effect/ui';
import type { Html } from 'effect/ui/html';
import { Download } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import * as Focus from '@/src/proposals/resume-workbench-focus';
import * as S from '@/src/proposals/resume-workbench-schema';
import * as Storage from '@/src/proposals/resume-workbench-storage';

const { FrameMessage } = S;
type H = S.H;
type Model = S.Model;
type FrameView = View.Input<typeof FrameMessage.Type>;

const secondaryFormats = [
  'Download plain text',
  'Download DOCX',
  'Download Markdown',
  'Copy plain text',
] as const;

function ghostUnderlinedLink<Msg>(h: Html.H<Msg>, label: string, link: { readonly href: string }) {
  return button(h, {
    variant: 'ghost',
    size: 'sm',
    element: h.a.attrs(link),
  }).children(h.span.class('underline underline-offset-4').children(label));
}

/** Semantic medium-weight (`500`) headings preserve heading navigation under the two-weight limit. */
export function screenTitle<Msg>(h: Html.H<Msg>, titleText: string, level: '1' | '2' | '3' = '3') {
  return Typography.large(h).attrs({ role: 'heading', 'aria-level': level }).children(titleText);
}

export function sectionTitle<Msg>(h: Html.H<Msg>, titleText: string, level: '3' | '4' = '4') {
  return Typography.large(h).attrs({ role: 'heading', 'aria-level': level }).children(titleText);
}

export function parentProfileLink<Msg>(h: Html.H<Msg>) {
  return ghostUnderlinedLink(h, 'Profile', { href: '/studio/profile' });
}

export function metaPills<Msg>(h: Html.H<Msg>, keyPrefix: string, parts: ReadonlyArray<string>) {
  return h.div
    .class('flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg-muted tabular-nums')
    .children(...parts.map((part, idx) => h.span.key(`${keyPrefix}-${idx}`).children(part)));
}

/** Anchored source-verification popover recording the return focus target for Browser Back. */
export function sourceCitation<Msg>(
  h: Html.H<Msg>,
  citationKey: string,
  source: Data.SourceCitation,
  linkLabel: string,
  navReturn?: {
    readonly returnTarget: string;
    readonly model: Model;
  },
) {
  const titleId = `${citationKey}-title`;
  const triggerTarget = `cite-trigger-${citationKey}`;
  const triggerBtn = button(h, {
    variant: 'ghost',
    size: 'sm',
  }).children(h.span.class('underline underline-offset-4').children(linkLabel));
  const mountedTrigger =
    navReturn === undefined
      ? triggerBtn
      : triggerBtn.onMount(Focus.target(navReturn.model, triggerTarget));
  const resolvedReturnTarget =
    navReturn === undefined ? '' : navReturn.returnTarget || triggerTarget;
  const linkBtn = button(h, {
    variant: 'outline',
    size: 'sm',
    element: h.a.attr(
      'href',
      navReturn === undefined
        ? source.studioPath
        : Storage.withCitationReturnParams(
            source.studioPath,
            navReturn.model.frameKey,
            resolvedReturnTarget,
          ),
    ),
    label: source.openLabel,
  });
  const mountedLink =
    navReturn === undefined
      ? linkBtn
      : linkBtn.onMount(
          Focus.citationReturnMount({
            frameKey: navReturn.model.frameKey,
            returnTarget: resolvedReturnTarget,
          }),
        );
  return popover(h, {
    key: citationKey,
    side: 'bottom',
    align: 'start',
    sideOffset: 6,
    view: (p) =>
      h.span.children(
        p.trigger(mountedTrigger),
        p
          .content({ width: 320 })
          ?.attr('aria-labelledby', titleId)
          .children(
            h.div
              .class('grid gap-2 p-3')
              .children(
                h.div
                  .attr('id', titleId)
                  .class('font-medium text-fg tabular-nums')
                  .children(source.title),
                metaPills(h, `${citationKey}-meta`, source.metaParts),
                text(h).children(source.excerpt),
                h.div.class('flex flex-wrap items-center gap-2 pt-1').children(mountedLink),
              ),
          ),
      ),
  });
}

export function confirmActionRow(
  h: H,
  model: Model,
  opts: {
    readonly className: string;
    readonly prompt: string;
    readonly tabularPrompt?: boolean;
    readonly confirmVariant: 'secondary' | 'destructive';
    readonly confirmLabel: string;
    readonly onConfirm: typeof FrameMessage.Type;
    readonly cancelLabel: string;
    readonly onCancel: typeof FrameMessage.Type;
    readonly cancelFocusTarget: string;
  },
) {
  return h.div.class(opts.className).children(
    opts.tabularPrompt
      ? Typography.muted(h).class('tabular-nums').children(opts.prompt)
      : Typography.muted(h).children(opts.prompt),
    h.div.class('flex flex-wrap items-center gap-x-3 gap-y-4').children(
      button(h, {
        variant: opts.confirmVariant,
        label: opts.confirmLabel,
        onPress: opts.onConfirm,
      }),
      button(h, {
        variant: 'outline',
        label: opts.cancelLabel,
        onPress: opts.onCancel,
      }).onMount(Focus.target(model, opts.cancelFocusTarget)),
    ),
  );
}

export function unusedFactCard(
  h: H,
  opts: {
    readonly key: string;
    readonly citationKey: string;
    readonly className: string;
    readonly model: Model;
    readonly role: Data.SampleRole;
    readonly fact: Data.BankFactCandidate;
    readonly actions: FrameView;
  },
) {
  const { key, citationKey, className, model, role, fact, actions } = opts;
  return h.div
    .key(key)
    .class(className)
    .children(
      h.div
        .class('flex w-full flex-wrap items-center justify-between gap-2')
        .children(
          Typography.muted(h).children(fact.projectTitle),
          sourceCitation(
            h,
            citationKey,
            Data.citationForCandidate(role, fact),
            `Fact ${fact.factNumber} source`,
            { returnTarget: '', model },
          ),
        ),
      text(h).children(fact.draftedBullet),
      actions,
    );
}

export function directPriorityPicker(
  h: H,
  frameKey: string,
  role: Data.SampleRole,
  value: Data.RolePriority,
  showVisibleLabel = false,
  focusOnRestore = false,
  model?: Model,
  disabled = false,
  visibleLabelText?: string,
  inlineLabel = false,
) {
  const selectId = `${frameKey}-prio-${role.id}`;
  const accessible = `Tie-break priority for ${role.employer}`;
  return select(h, {
    key: selectId,
    id: selectId,
    disabled,
    items: Data.priorityOptions,
    value,
    onValueChange: (next) => {
      const match = Data.priorityOptions.find((item) => item.value === next);
      return match
        ? FrameMessage.SetPriority({ roleId: role.id, priority: match.value })
        : undefined;
    },
    view: (p) =>
      h.div.class(inlineLabel ? 'flex shrink-0 items-center gap-2' : 'grid gap-1').children(
        showVisibleLabel &&
          uiLabel(h, {
            htmlFor: selectId,
            ...(inlineLabel ? { className: 'shrink-0 text-fg-muted' } : {}),
          }).children(visibleLabelText ?? accessible),
        p
          .trigger(
            { className: 'min-h-control min-w-control', attrs: { 'aria-label': accessible } },
            p.value(),
          )
          .onMount(
            Focus.target(
              model,
              `prio-picker-${role.id}`,
              focusOnRestore && `restored-role-${role.id}`,
            ),
          ),
        p.content(
          {},
          ...Data.priorityOptions.map((opt) => p.item({ value: opt.value }, opt.label)),
        ),
      ),
  });
}

function renderRegenReviewCard(h: H, frameKey: string, model: Model, syncOffline: boolean) {
  const verifying = model.regenPhase === 'verifying';
  return h.div
    .attrs({ role: 'region', 'aria-label': 'Proposed full-resume regeneration' })
    .class('grid gap-3 rounded-surface border border-line bg-surface p-3')
    .children(
      verifying && h.span.class('sr-only').onMount(Focus.regenVerifyTimerMount({})),
      Typography.muted(h).children(
        verifying
          ? 'Simulated check in this proposal: checking fresh draft against bank facts and Pangram 4.2… Current confirmed lines stay live while verification runs. No Pangram call is made here.'
          : 'Simulated check passed in this proposal (grounded & 100% human-written). No Pangram call was made — review the proposed wording below before replacing your confirmed lines:',
      ),
      !verifying &&
        h.div
          .class(
            'grid max-h-56 gap-2.5 overflow-y-auto rounded-surface border border-line bg-bg p-3',
          )
          .children(
            h.div
              .class('grid gap-1')
              .children(
                Typography.muted(h).children('Proposed summary'),
                text(h).children(Data.sampleHeader.summaryRewrite),
              ),
            ...model.regenSnapshot.map((role) =>
              h.div
                .key(`${frameKey}-regen-prev-${role.roleId}`)
                .class('grid gap-1 border-t border-line pt-2')
                .children(
                  Typography.muted(h).children(`${role.employer} (${role.title})`),
                  ...role.bullets.map((b) =>
                    text(h).key(`${frameKey}-rp-${b.id}`).children(`• ${b.text}`),
                  ),
                ),
            ),
          ),
      h.div.class('flex flex-wrap items-center justify-between gap-x-3 gap-y-4').children(
        button(h, {
          variant: 'outline',
          label: 'Keep current lines',
          onPress: FrameMessage.CancelQueuedRegeneration(),
        }).onMount(Focus.target(model, verifying && 'cancel-regeneration')),
        button(h, {
          variant: 'destructive',
          disabled: verifying || syncOffline,
          label: 'Replace current lines',
          onPress: FrameMessage.ApplyVerifiedRegeneration(),
        }).onMount(Focus.target(model, !verifying && 'apply-regeneration')),
      ),
    );
}

function regenHelperText(aiOffline: boolean, syncOffline: boolean): string {
  if (aiOffline) {
    return 'Full regeneration is unavailable while the Studio model is offline.';
  }
  if (syncOffline) {
    return 'Choose Retry refresh above before regenerating confirmed lines.';
  }
  return 'Full regeneration previews a fresh simulated draft before replacing lines.';
}

function workbenchTopBar(
  h: H,
  frameKey: string,
  model: Model,
  aiOffline = false,
  syncOffline = false,
) {
  const hasDrafts = S.hasAnyStoredDraft(model) || S.hasAnyStagedSwap(model);
  return h.div
    .attrs({ 'data-workbench-toolbar': frameKey })
    .class('grid gap-5 border-b border-line pb-3')
    .children(
      h.div
        .class('flex flex-wrap items-center justify-between gap-x-3 gap-y-5')
        .children(
          h.div
            .class('flex flex-wrap items-center gap-x-2 gap-y-2')
            .children(
              parentProfileLink(h),
              screenTitle(h, 'General resume'),
              Typography.muted(h).children(syncOffline ? 'Last confirmed' : 'Live'),
            ),
          ghostUnderlinedLink(h, 'Public PDF', { href: '/resume.pdf' }),
        ),
      h.div.class('flex flex-wrap items-center gap-x-3 gap-y-4').children(
        button(h, {
          variant: 'primary',
          icon: Download,
          label: 'Download PDF',
          onPress: FrameMessage.DemoReceipt({
            note: 'Demo preview: prepared PDF export from confirmed resume lines.',
          }),
        }),
        button(h, {
          variant: 'outline',
          label: model.moreActionsOpen ? 'Close more' : 'Exports & versions',
          onPress: FrameMessage.ToggleMoreActions(),
        })
          .attr('aria-expanded', model.moreActionsOpen ? 'true' : 'false')
          .onMount(Focus.target(model, 'more-actions-toggle')),
      ),
      h.div
        .attrs({ role: 'status', 'aria-live': 'polite', tabindex: '-1' })
        .class(
          model.statusReceipt === ''
            ? 'sr-only'
            : 'rounded-control text-caption text-success-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg',
        )
        .onMount(Focus.target(model, 'status-receipt'))
        .children(model.statusReceipt),
      model.regenPhase !== 'idle' && renderRegenReviewCard(h, frameKey, model, syncOffline),
      model.moreActionsOpen &&
        h.div.class('grid gap-4 rounded-surface border border-line bg-surface p-3').children(
          h.div.class('flex flex-wrap items-center gap-x-3 gap-y-4').children(
            ...secondaryFormats.map((fmt) =>
              button(h, {
                variant: 'outline',
                label: fmt,
                onPress: FrameMessage.DemoReceipt({ note: `Demo preview: ${fmt.toLowerCase()}.` }),
              }).key(`${frameKey}-${fmt}`),
            ),
            button(h, {
              variant: 'secondary',
              disabled: syncOffline,
              label: 'Save version',
              onPress: FrameMessage.DemoReceipt({
                note: 'Demo preview: saved Version 3 snapshot.',
              }),
            }),
            button(h, {
              variant: 'ghost',
              className: 'tabular-nums',
              label: 'Saved versions (2)',
              onPress: FrameMessage.DemoReceipt({
                note: 'Demo preview: Version 2 (Saved) and Version 1 (Before rewrite).',
              }),
            }),
          ),
          h.div.class('grid gap-3 border-t border-line pt-3').children(
            model.confirmRegenerate && !aiOffline && !syncOffline
              ? confirmActionRow(h, model, {
                  className: 'flex flex-wrap items-center justify-between gap-3',
                  prompt: hasDrafts
                    ? 'Queue a fresh draft from your current bank? Confirmed lines stay live during verification, and unsaved local drafts stay intact.'
                    : 'Queue a fresh draft from your current bank? Confirmed lines stay live until you review and apply the previewed draft.',
                  confirmVariant: 'secondary',
                  confirmLabel: 'Preview new draft',
                  onConfirm: FrameMessage.ConfirmRegenerate(),
                  cancelLabel: 'Keep current resume',
                  onCancel: FrameMessage.CancelRegenerate(),
                  cancelFocusTarget: 'keep-regenerate',
                })
              : h.div.class('flex flex-wrap items-center justify-between gap-3').children(
                  Typography.muted(h).children(regenHelperText(aiOffline, syncOffline)),
                  button(h, {
                    variant: 'outline',
                    disabled: aiOffline || syncOffline,
                    label: 'Write entire resume again',
                    onPress: FrameMessage.AskRegenerate(),
                  }).onMount(Focus.target(model, 'ask-regenerate')),
                ),
          ),
        ),
    );
}

export function workbenchFrame(
  h: H,
  frameKey: string,
  model: Model,
  desktop: boolean,
  aiOffline: boolean,
  syncOffline: boolean,
  bannerNode: FrameView,
  ...body: ReadonlyArray<FrameView>
) {
  return h.div
    .class(desktop ? 'grid min-w-0 gap-4 p-4' : 'grid min-w-0 gap-3 p-3')
    .children(workbenchTopBar(h, frameKey, model, aiOffline, syncOffline), bannerNode, ...body);
}
