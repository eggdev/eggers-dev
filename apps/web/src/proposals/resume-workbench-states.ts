import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { icon } from '@repo/design-system/ui/web/icon';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { FileText, ShieldAlert } from 'lucide';

import * as Data from '@/src/proposals/resume-workbench-data';
import { DirectionFrame } from '@/src/proposals/resume-workbench-directions';
import * as Shared from '@/src/proposals/resume-workbench-shared';

export type ProposalStateKind =
  | 'empty'
  | 'loading'
  | 'load-error'
  | 'refresh-error'
  | 'refused'
  | 'offline'
  | 'no-access';

export const stateCaptions: Readonly<globalThis.Record<ProposalStateKind, string>> = {
  empty: 'Empty resume',
  loading: 'Loading skeleton',
  'load-error': 'First-load error — retry the load',
  'refresh-error': 'Refresh error (resume retained)',
  refused: 'Write refused (live line kept)',
  offline: 'AI model offline (manual editing live)',
  'no-access': 'Access expired (content cleared)',
};

const DirectionIdSchema = Schema.Literals(['a', 'b', 'c']);

function stateHeader<Msg>(h: Html.H<Msg>, directionId: 'a' | 'b' | 'c') {
  const modeLabel = {
    a: 'Inline dossier',
    b: 'Bank split desk',
    c: 'Section outline',
  }[directionId];
  return h.div
    .class('flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3')
    .children(
      h.div
        .class('flex flex-wrap items-center gap-1.5')
        .children(Shared.parentProfileLink(h), Shared.screenTitle(h, 'General resume')),
      badge(h, { variant: 'secondary', label: modeLabel }),
    );
}

const StandaloneStateProps = Schema.Struct({
  directionId: DirectionIdSchema,
  kind: Schema.Literals(['empty', 'load-error']),
});

const StandaloneStateModel = Schema.Struct({
  receipt: Schema.String,
});

const StandaloneStateMessage = UiSchema.TaggedEnum({
  TriggerAction: { note: Schema.String },
});

const StandaloneStateFrame = Html.component({
  name: 'ResumeWorkbenchStandaloneStateFrame',
  props: StandaloneStateProps,
  model: StandaloneStateModel,
  message: StandaloneStateMessage,
}).make({
  init: () => ({ receipt: '' }),
  update: {
    TriggerAction: ($, { note }) => $.evolve({ receipt: note }),
  },
  view: (h, model) => {
    const { directionId, kind } = h.props;
    return h.div
      .class('grid gap-4 p-4')
      .style({ '--font-weight-semibold': 'var(--font-weight-medium)' })
      .children(
        stateHeader(h, directionId),
        h.div
          .attrs({ role: 'status', 'aria-live': 'polite' })
          .class(model.receipt === '' ? 'sr-only' : 'text-caption text-success-fg')
          .children(model.receipt),
        kind === 'empty'
          ? emptyState(h, {
              title: 'No resume drafted yet',
              description:
                'Your knowledge bank holds 3 roles and 9 verified facts ready to assemble into a grounded resume.',
              action: button(h, {
                variant: 'primary',
                icon: FileText,
                label: 'Write general resume',
                onPress: StandaloneStateMessage.TriggerAction({
                  note: 'Demo preview: queued first general resume draft from 3 roles and 9 verified facts.',
                }),
              }),
            })
          : emptyState(h, {
              tone: 'error',
              title: 'Could not load your resume',
              description: 'Check your connection and try loading your resume again.',
              action: button(h, {
                variant: 'outline',
                label: 'Try loading again',
                onPress: StandaloneStateMessage.TriggerAction({
                  note: 'Demo preview: retrying initial resume query…',
                }),
              }),
            }),
      );
  },
});

function renderLoadingByDirection<Msg>(h: Html.H<Msg>, directionId: 'a' | 'b' | 'c') {
  if (directionId === 'c') {
    return h.div
      .class('grid gap-3')
      .children(
        skeleton(h, { height: 5, width: '48%' }),
        skeleton(h, { height: 12 }),
        h.div
          .class('grid gap-2 rounded-surface border border-line bg-surface p-3')
          .children(
            skeleton(h, { height: 11 }),
            skeleton(h, { height: 11 }),
            skeleton(h, { height: 11 }),
          ),
      );
  }
  if (directionId === 'b') {
    return h.div
      .class('grid gap-3')
      .children(
        skeleton(h, { height: 5, width: '36%' }),
        skeleton(h, { height: 12 }),
        h.div
          .class('flex items-center justify-between gap-2 pt-2')
          .children(
            skeleton(h, { height: 6, width: '52%' }),
            skeleton(h, { height: 9, width: '34%' }),
          ),
        skeleton(h, { height: 14 }),
        skeleton(h, { height: 14 }),
      );
  }
  return h.div
    .class('grid gap-3')
    .children(
      skeleton(h, { height: 6, width: '44%' }),
      skeleton(h, { height: 4, width: '72%' }),
      skeleton(h, { height: 5, width: '35%' }),
      skeleton(h, { height: 14 }),
      h.div
        .class('flex items-center justify-between gap-2 pt-2')
        .children(
          skeleton(h, { height: 6, width: '54%' }),
          skeleton(h, { height: 9, width: '30%' }),
        ),
      skeleton(h, { height: 14 }),
    );
}

export function renderStateFrame<Msg>(
  h: Html.H<Msg>,
  directionId: 'a' | 'b' | 'c',
  state: ProposalStateKind,
  frameKey: string,
) {
  if (state === 'empty' || state === 'load-error') {
    return StandaloneStateFrame(h, {
      key: `${frameKey}-standalone`,
      props: { directionId, kind: state },
    });
  }

  if (state === 'loading') {
    return h.div
      .key(frameKey)
      .attrs({ role: 'status', 'aria-label': 'Loading general resume' })
      .class('grid gap-4 p-4')
      .children(
        stateHeader(h, directionId),
        h.div
          .class('flex items-center justify-between gap-2')
          .children(
            skeleton(h, { height: 9, width: '38%' }),
            skeleton(h, { height: 9, width: '36%' }),
          ),
        renderLoadingByDirection(h, directionId),
      );
  }

  if (state === 'refresh-error') {
    return DirectionFrame(h, {
      key: `${frameKey}-comp`,
      props: {
        frameKey,
        direction: directionId,
        desktop: false,
        bannerKind: 'retry',
      },
    });
  }

  if (state === 'refused') {
    return DirectionFrame(h, {
      key: `${frameKey}-comp`,
      props: {
        frameKey,
        direction: directionId,
        desktop: false,
        initialSelectedId: 'bs-1',
        initialRefusedDraft: Data.refusedSampleDraft,
      },
    });
  }

  if (state === 'offline') {
    return DirectionFrame(h, {
      key: `${frameKey}-comp`,
      props: {
        frameKey,
        direction: directionId,
        desktop: false,
        bannerKind: 'offline',
      },
    });
  }

  return h.div
    .key(frameKey)
    .class('grid gap-4 p-4')
    .style({ '--font-weight-semibold': 'var(--font-weight-medium)' })
    .children(
      stateHeader(h, directionId),
      emptyState(h, {
        tone: 'error',
        icon: icon(h, { icon: ShieldAlert, size: 24 }),
        title: 'Studio session expired',
        description:
          'Private resume drafts and bank facts were cleared from this tab. Sign in again through Cloudflare Access to continue editing, or return to the public page.',
        action: h.div.class('flex flex-wrap items-center justify-center gap-2').children(
          button(h, {
            variant: 'secondary',
            element: h.a.attr('href', '/studio/profile/resume'),
            label: 'Sign in to Studio',
          }),
          button(h, {
            variant: 'ghost',
            element: h.a.attr('href', '/'),
            label: 'Return to public page',
          }),
        ),
      }),
    );
}
