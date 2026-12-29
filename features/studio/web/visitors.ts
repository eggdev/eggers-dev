import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/visitors-screen';
import * as Work from '@features/studio/web/jobs';
import * as PublicChat from '@repo/chat/contract/public-chat';
import type * as VisitorChats from '@repo/chat/types/visitor-chats';
import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, filterOf, formatAskedAt, formatLatency, keyOf, turnPillOf } = ScreenModel;

type State = typeof ScreenModel.definition.model.Type;
type Msg = typeof Message.Type;

const filterLabels: Readonly<globalThis.Record<PublicChat.VisitorChatFilter, string>> = {
  all: 'Visitors',
  unanswered: 'Unanswered',
  'fit-checks': 'Fit checks',
  owner: 'My tests',
};

function filterLabelOf(
  value: PublicChat.VisitorChatFilter,
  summary: VisitorChats.VisitorChatSummary | null,
): string {
  if (value === 'owner' && summary && summary.ownerTests > 0) {
    return `${filterLabels.owner} (${summary.ownerTests.toLocaleString('en-US')})`;
  }
  return filterLabels[value];
}

function summaryBar(h: Html.H<Msg>, summary: VisitorChats.VisitorChatSummary) {
  const items = [
    { label: 'Total', value: summary.total },
    { label: 'Last 7 days', value: summary.last7Days },
    { label: 'Unanswered', value: summary.unanswered },
    { label: 'Fit checks', value: summary.fitChecks },
    { label: 'Visitors', value: summary.uniqueVisitors },
  ];
  return h.section
    .attr('aria-label', 'Visitor chat summary')
    .class('flex flex-wrap gap-x-6 gap-y-2 border-b border-line pb-3 text-caption tabular-nums')
    .children(
      items.map((item) =>
        h.div
          .key(item.label)
          .class('flex items-baseline gap-1.5')
          .children(
            h.span.class('text-fg-muted').children(item.label),
            h.span.class('font-medium text-fg').children(item.value.toLocaleString('en-US')),
          ),
      ),
    );
}

function filterBar(
  h: Html.H<Msg>,
  filter: PublicChat.VisitorChatFilter,
  summary: VisitorChats.VisitorChatSummary | null,
) {
  return h.nav
    .attr('aria-label', 'Visitor chat filters')
    .class('flex min-w-0 gap-1 overflow-x-auto')
    .children(
      PublicChat.visitorChatFilters.map((value) =>
        button(h, {
          variant: filter === value ? 'secondary' : 'ghost',
          label: filterLabelOf(value, summary),
          className: 'shrink-0',
          onPress: filter === value ? undefined : Message.Filtered({ filter: value }),
        })
          .key(value)
          .attr('aria-pressed', filter === value ? 'true' : 'false'),
      ),
    );
}

function turnRow(
  h: Html.H<Msg>,
  turn: VisitorChats.VisitorChatTurn,
  now: number,
  updatingVisitor: string,
) {
  const pill = turnPillOf(turn);
  const visitorTag = turn.visitorLabel || 'guest';
  const toggleLabel = turn.isOwner ? 'Mark as visitor' : 'Mark visitor as mine';
  const updatingThis = updatingVisitor === turn.visitor;
  const updatingAny = updatingVisitor.length > 0;
  return h.article
    .key(turn.id)
    .attr('role', 'listitem')
    .class('grid gap-2 border-b border-line py-4 last:border-b-0')
    .children(
      h.div.class('flex flex-wrap items-center justify-between gap-2').children(
        h.div
          .class(
            'flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg-muted tabular-nums',
          )
          .children(
            h.span.children('Visitor ', h.span.class('font-mono').children(visitorTag)),
            turn.source &&
              badge(h, { variant: 'outline', size: 'sm', label: `from=${turn.source}` }),
            turn.location && h.span.children(turn.location),
            turn.org && h.span.children(turn.org),
            h.span.children(formatAskedAt(turn.askedAt, now)),
            h.span.children(formatLatency(turn.latencyMs)),
          ),
        h.div.class('flex flex-wrap items-center gap-2').children(
          pill && badge(h, { variant: pill.variant, size: 'sm', label: pill.label }),
          button(h, {
            variant: 'ghost',
            size: 'sm',
            label: toggleLabel,
            accessibleName: `${toggleLabel} (${visitorTag})`,
            loading: updatingThis,
            disabled: updatingAny,
            onPress: Message.OwnerToggled({ visitor: turn.visitor, isOwner: !turn.isOwner }),
          }),
        ),
      ),
      h.div.class('font-medium whitespace-pre-wrap').children(turn.question),
      turn.answer.trim()
        ? h.div
            .class('whitespace-pre-wrap text-fg-muted')
            .children(bodyText(h).children(turn.answer))
        : turn.status === 'failed' &&
            Typography.muted(h).children('The response stopped before completing.'),
    );
}

function emptyView(h: Html.H<Msg>, filter: PublicChat.VisitorChatFilter) {
  if (filter === 'owner') {
    return emptyState(h, {
      title: 'No owner test chats yet',
      description:
        'Public chat questions sent from your signed-in browser or marked as yours appear here.',
      action: button(h, {
        variant: 'secondary',
        label: 'Show visitor chats',
        onPress: Message.Filtered({ filter: 'all' }),
      }),
    }).key('visitors-empty-owner');
  }
  if (filter === 'unanswered') {
    return emptyState(h, {
      title: 'No unanswered visitor questions',
      description: 'Questions your public bank could not answer appear here.',
      action: button(h, {
        variant: 'secondary',
        label: 'Show visitor chats',
        onPress: Message.Filtered({ filter: 'all' }),
      }),
    }).key('visitors-empty-unanswered');
  }
  if (filter === 'fit-checks') {
    return emptyState(h, {
      title: 'No visitor fit checks yet',
      description: 'Job descriptions visitors paste into your public chat appear here.',
      action: button(h, {
        variant: 'secondary',
        label: 'Show visitor chats',
        onPress: Message.Filtered({ filter: 'all' }),
      }),
    }).key('visitors-empty-fit-checks');
  }
  return emptyState(h, {
    title: 'No visitor chats yet',
    description: 'Questions visitors ask on your public page appear here.',
  }).key('visitors-empty-all');
}

function results(h: Html.H<Msg>, state: State, key: string, filter: PublicChat.VisitorChatFilter) {
  const refreshing = state.key !== key;
  const problem = refreshing ? '' : state.problem;
  const ready = !refreshing && !problem;
  const stale = refreshing || Boolean(problem);
  return h.div.class('grid gap-4 pb-8').children(
    Typography.muted(h).children('Questions and fit checks visitors asked on your public page.'),
    state.summary && summaryBar(h, state.summary),
    problem &&
      emptyState(h, {
        tone: 'error',
        title: problem,
        action: button(h, {
          variant: 'secondary',
          label: 'Retry visitor chats',
          onPress: Message.Retried(),
        }),
      }),
    state.turns.length > 0 &&
      h.div
        .key('visitors-list')
        .attrs({
          role: 'list',
          'aria-label': 'Visitor chats',
          'aria-busy': refreshing ? 'true' : undefined,
        })
        .class(stale && 'opacity-60')
        .children(state.turns.map((turn) => turnRow(h, turn, state.now, state.updatingVisitor))),
    refreshing && state.turns.length === 0 && Work.listSkeleton(h),
    ready && state.turns.length === 0 && emptyView(h, filter),
  );
}

export const VisitorsScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, state) => {
      const key = keyOf(h.props, state);
      const filter = filterOf(h.props.filter);
      return Workspace.collection(h, {
        title: 'Visitor chats',
        back: h.a
          .attr('href', Studio.studioPaths.profile)
          .class(Work.linkStyle)
          .children('Profile'),
        filters: filterBar(h, filter, state.summary),
        children: results(h, state, key, filter),
      });
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
