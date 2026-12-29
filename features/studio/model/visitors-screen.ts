import * as Work from '@features/studio/model/jobs-screen';
import { MarkVisitorOwnerAction } from '@features/studio/model/visitors-owner-action';
import * as Routes from '@repo/application/ui/routes';
import type { Update } from '@repo/application/ui/update';
import * as PublicChat from '@repo/chat/contract/public-chat';
import * as VisitorChats from '@repo/chat/types/visitor-chats';
import * as VisitorChatsHttp from '@repo/chat/ui/visitor-chats-http';
import { Effect, Layer, Schema, Stream } from 'effect';
import { Command, Component, Head, Router, Subscription, UiSchema } from 'effect/ui';

const pageLimit = 50;

export class VisitorsAction extends Command.Service<VisitorsAction>()('StudioVisitors/SetFilter', {
  args: { filter: VisitorChats.visitorChatFilter },
  success: Schema.String,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Router.Router,
      (router) =>
        ({ filter }) =>
          router
            .navigate(
              Routes.WebRoute.Visitors.href({
                search: filter === 'all' ? {} : { filter },
              }),
              { replace: true },
            )
            .pipe(Effect.as('')),
    ),
  );
}

export const Message = UiSchema.TaggedEnum({
  Filtered: { filter: VisitorChats.visitorChatFilter },
  Retried: {},
  OwnerToggled: { visitor: Schema.String, isOwner: Schema.Boolean },
  OwnerMarked: { visitor: Schema.String, ok: Schema.Boolean },
  Received: {
    key: Schema.String,
    data: Schema.NullOr(VisitorChats.visitorChatsResponse),
    problem: Schema.String,
  },
  ClockRead: { now: Schema.Number },
});

const props = Schema.Struct({
  filter: Schema.optionalKey(Schema.String),
  pulseVersion: Schema.Int,
});

const model = Schema.Struct({
  summary: Schema.NullOr(VisitorChats.visitorChatSummary),
  turns: VisitorChats.visitorChatsResponse.fields.turns,
  key: Schema.String,
  problem: Schema.String,
  updatingVisitor: Schema.String,
  revision: Schema.Int,
  now: Schema.Number,
});

export function filterOf(value?: string): PublicChat.VisitorChatFilter {
  return PublicChat.visitorChatFilters.find((candidate) => candidate === value) ?? 'all';
}

export function keyOf(p: typeof props.Type, state: typeof model.Type): string {
  return JSON.stringify([filterOf(p.filter), p.pulseVersion, state.revision]);
}

export function formatLatency(latencyMs: number): string {
  if (latencyMs >= 1000) {
    return `${(latencyMs / 1000).toFixed(1)}s`;
  }
  return `${Math.max(0, Math.round(latencyMs))}ms`;
}

export function formatAskedAt(askedAt: number, now: number): string {
  if (now > 0) {
    const diffMs = Math.max(0, now - askedAt);
    const minutes = Math.floor(diffMs / 60_000);
    if (minutes < 1) {
      return 'Just now';
    }
    if (minutes < 60) {
      return `${minutes}m ago`;
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
      return `${hours}h ago`;
    }
    const days = Math.floor(hours / 24);
    if (days < 7) {
      return `${days}d ago`;
    }
  }
  return new Date(askedAt).toISOString().slice(0, 16).replace('T', ' ');
}

export type TurnPill = {
  readonly label: string;
  readonly variant: 'destructive-light' | 'warning-light' | 'success-light' | 'info' | 'outline';
};

export function turnPillOf(
  turn: Pick<VisitorChats.VisitorChatTurn, 'status' | 'known' | 'fitVerdict'>,
): TurnPill | null {
  if (turn.status === 'failed') {
    return { label: 'Failed', variant: 'destructive-light' };
  }
  if (!turn.known) {
    return { label: 'Unanswered', variant: 'warning-light' };
  }
  if (turn.fitVerdict === 'strong') {
    return { label: 'Strong fit', variant: 'success-light' };
  }
  if (turn.fitVerdict === 'partial') {
    return { label: 'Partial fit', variant: 'info' };
  }
  if (turn.fitVerdict === 'not-a-fit') {
    return { label: 'Not a fit', variant: 'outline' };
  }
  return null;
}

export const definition = { name: 'VisitorsScreen', props, model, message: Message };
const component = Component.define(definition);

function readTurns(filter: PublicChat.VisitorChatFilter, key: string) {
  return Stream.fromEffect(
    VisitorChatsHttp.queryVisitorChats({ filter, limit: pageLimit }).pipe(
      Effect.match({
        onSuccess: (data) => Message.Received({ key, data, problem: '' }),
        onFailure: () =>
          Message.Received({
            key,
            data: null,
            problem: 'Could not read visitor chats. Try again.',
          }),
      }),
    ),
  );
}

export const logic = {
  head: () => [Head.title('Visitor chats')],
  init: component.init((): typeof model.Type => ({
    summary: null,
    turns: [],
    key: '',
    problem: '',
    updatingVisitor: '',
    revision: 0,
    now: 0,
  })),
  update: {
    ClockRead: ($: Update<typeof component>, { now }: typeof Message.cases.ClockRead.Type) =>
      $.evolve({ now }),
    Filtered: ($: Update<typeof component>, { filter }: typeof Message.cases.Filtered.Type) =>
      $.run(VisitorsAction.make({ filter }).pipe(Command.asNoop)),
    Retried: ($: Update<typeof component>) => $.evolve({ revision: $.model.revision + 1 }),
    OwnerToggled: (
      $: Update<typeof component>,
      { visitor, isOwner }: typeof Message.cases.OwnerToggled.Type,
    ) =>
      $.evolve({ updatingVisitor: visitor, problem: '' }).run(
        MarkVisitorOwnerAction.make({ visitor, isOwner }).pipe(
          Command.map((ok) => Message.OwnerMarked({ visitor, ok })),
        ),
      ),
    OwnerMarked: (
      $: Update<typeof component>,
      { visitor, ok }: typeof Message.cases.OwnerMarked.Type,
    ) => {
      const updatingVisitor = $.model.updatingVisitor === visitor ? '' : $.model.updatingVisitor;
      if (!ok) {
        return $.evolve({
          updatingVisitor,
          problem: 'Could not update visitor classification. Try again.',
        });
      }
      return $.evolve({ updatingVisitor, revision: $.model.revision + 1 });
    },
    Received: (
      $: Update<typeof component>,
      { key, data, problem }: typeof Message.cases.Received.Type,
    ) => {
      if (key !== keyOf($.props, $.model)) {
        return $;
      }
      return $.evolve({
        key,
        problem,
        ...(data ? { summary: data.summary, turns: data.turns } : {}),
      });
    },
  },
  subscriptions: component.subscriptions(({ model: state, props: p }) => {
    const key = keyOf(p, state);
    const filter = filterOf(p.filter);
    return [
      Subscription.make(
        'studio-visitors-clock',
        Work.minuteClock.pipe(Stream.map((now) => Message.ClockRead({ now }))),
      ),
      Subscription.make('studio-visitors-list', [key], () => readTurns(filter, key)),
    ];
  }),
};

export const layers = Layer.mergeAll(VisitorsAction.layer, MarkVisitorOwnerAction.layer);
