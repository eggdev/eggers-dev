import type {
  AnswerEnd,
  AskPublicChat,
  ChatTurn,
  PublicPage,
} from '@features/public-page/model/public-page-source';
import type { Update } from '@repo/application/ui/update';
import * as PublicChatContract from '@repo/chat/contract/public-chat';
import { Array, Effect, Queue, Schema, Stream } from 'effect';
import { Component, Subscription, UiSchema } from 'effect/ui';

const TurnState = Schema.Literals(['waiting', 'streaming', 'known', 'unknown', 'failed']);

export const Turn = Schema.Struct({
  id: Schema.Int,
  question: Schema.String,
  answer: Schema.String,
  state: TurnState,
  reason: Schema.String,
});
export type Turn = typeof Turn.Type;

const ContactSchema = Schema.Struct({
  email: Schema.optionalKey(Schema.String),
  phone: Schema.optionalKey(Schema.String),
  place: Schema.optionalKey(Schema.String),
  links: Schema.optionalKey(
    Schema.Array(Schema.Struct({ label: Schema.String, url: Schema.String })),
  ),
});

export const PublicPageSchema = Schema.Struct({
  name: Schema.String,
  first: Schema.String,
  headline: Schema.String,
  pitch: Schema.String,
  contact: ContactSchema,
  questions: Schema.Array(Schema.String),
  chat: Schema.Boolean,
  resume: Schema.Boolean,
  updatedAt: Schema.String,
  search: Schema.Struct({
    title: Schema.String,
    description: Schema.String,
    previewImage: Schema.String,
    showInSearch: Schema.Boolean,
  }),
});

export const ChatMessage = UiSchema.TaggedEnum({
  DraftChanged: { text: Schema.String },
  AskSubmitted: { question: Schema.String },
  ChunkReceived: { id: Schema.Int, text: Schema.String },
  TurnFinished: { id: Schema.Int, known: Schema.Boolean },
  TurnFailed: { id: Schema.Int, reason: Schema.String },
});
export type ChatMessage = typeof ChatMessage.Type;

export const hasContact = (page: PublicPage) =>
  Array.isReadonlyArrayNonEmpty(Object.keys(page.contact));

const earlierTurns = (turns: ReadonlyArray<Turn>): ReadonlyArray<ChatTurn> =>
  turns
    .filter((turn) => turn.state === 'known' || turn.state === 'unknown')
    .map((turn) => ({
      question: turn.question,
      answer: turn.answer.slice(0, PublicChatContract.publicChatLimits.answer),
    }));

function showNewest() {
  if (typeof globalThis.requestAnimationFrame !== 'function') {
    return;
  }
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  globalThis.requestAnimationFrame(() => {
    globalThis.scrollTo({
      top: globalThis.document.documentElement.scrollHeight,
      behavior: still ? 'auto' : 'smooth',
    });
  });
}

function streamAnswer(
  askChat: AskPublicChat,
  turnId: number,
  question: string,
  turns: ReadonlyArray<ChatTurn>,
): Stream.Stream<ChatMessage> {
  return Stream.callback<ChatMessage>((queue) =>
    Effect.gen(function* () {
      let closed = false;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          closed = true;
        }),
      );
      const run = async () => {
        const end: AnswerEnd = await askChat({
          question,
          turns,
          onText: (chunk) => {
            if (!closed) {
              Queue.offerUnsafe(queue, ChatMessage.ChunkReceived({ id: turnId, text: chunk }));
            }
          },
        });
        if (closed) {
          return;
        }
        closed = true;
        Queue.offerUnsafe(
          queue,
          'failed' in end
            ? ChatMessage.TurnFailed({ id: turnId, reason: end.failed })
            : ChatMessage.TurnFinished({ id: turnId, known: end.known }),
        );
        Queue.endUnsafe(queue);
      };
      void run();
    }),
  );
}

export const definition = {
  name: 'PublicChatIsland',
  props: Schema.Struct({ page: PublicPageSchema }),
  model: Schema.Struct({
    page: PublicPageSchema,
    turns: Schema.Array(Turn),
    draft: Schema.String,
  }),
  message: ChatMessage,
};

const component = Component.define(definition);

export function makePublicChatLogic(askChat: AskPublicChat) {
  return {
    init: component.init(({ props }) => ({ page: props.page, turns: [], draft: '' })),
    update: {
      DraftChanged: (
        $: Update<typeof component>,
        { text: draft }: typeof ChatMessage.cases.DraftChanged.Type,
      ) => $.evolve({ draft }),
      AskSubmitted: (
        $: Update<typeof component>,
        { question }: typeof ChatMessage.cases.AskSubmitted.Type,
      ) => {
        const trimmed = question.trim();
        const last = $.model.turns.at(-1);
        const busy = last?.state === 'waiting' || last?.state === 'streaming';
        const answered = $.model.turns.filter((turn) => turn.state !== 'failed');
        const full = answered.length >= PublicChatContract.publicChatLimits.questions;
        if (!trimmed || busy || full) {
          return $;
        }
        showNewest();
        return $.evolve({
          draft: '',
          turns: [
            ...$.model.turns,
            {
              id: $.model.turns.length,
              question: trimmed,
              answer: '',
              state: 'waiting',
              reason: '',
            },
          ],
        });
      },
      ChunkReceived: (
        $: Update<typeof component>,
        { id, text: chunk }: typeof ChatMessage.cases.ChunkReceived.Type,
      ) => {
        showNewest();
        return $.evolve({
          turns: $.model.turns.map((turn) =>
            turn.id === id ? { ...turn, answer: turn.answer + chunk, state: 'streaming' } : turn,
          ),
        });
      },
      TurnFinished: (
        $: Update<typeof component>,
        { id, known }: typeof ChatMessage.cases.TurnFinished.Type,
      ) => {
        showNewest();
        return $.evolve({
          turns: $.model.turns.map((turn) =>
            turn.id === id ? { ...turn, state: known ? 'known' : 'unknown' } : turn,
          ),
        });
      },
      TurnFailed: (
        $: Update<typeof component>,
        { id, reason }: typeof ChatMessage.cases.TurnFailed.Type,
      ) => {
        showNewest();
        return $.evolve({
          turns: $.model.turns.map((turn) =>
            turn.id === id ? { ...turn, state: 'failed', reason } : turn,
          ),
        });
      },
    },
    subscriptions: component.subscriptions(({ model }) => {
      const pending = model.turns.find(
        (turn) => turn.state === 'waiting' || turn.state === 'streaming',
      );
      if (!pending) {
        return [];
      }
      const earlier = earlierTurns(model.turns.slice(0, pending.id));
      return [
        Subscription.make(
          `public-chat-turn-${pending.id}`,
          streamAnswer(askChat, pending.id, pending.question, earlier),
        ),
      ];
    }),
  };
}
