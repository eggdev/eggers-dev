import type {
  AnswerEnd,
  AskPublicChat,
  ChatTurn,
  PublicPage,
} from '@features/public-page/model/public-page-source';
import type { Update } from '@repo/application/ui/update';
import * as PublicChatContract from '@repo/chat/contract/public-chat';
import { Array, Effect, Option, Queue, Schema, Stream } from 'effect';
import { Component, Subscription, UiSchema } from 'effect/ui';

export type BrowserSessionStorage = {
  readonly read: () => string | null;
  readonly write: (value: string) => void;
};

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
  RetryTurn: { id: Schema.Int },
  ChunkReceived: { id: Schema.Int, text: Schema.String },
  TurnFinished: { id: Schema.Int, known: Schema.Boolean },
  TurnFailed: { id: Schema.Int, reason: Schema.String },
});
export type ChatMessage = typeof ChatMessage.Type;

export const hasContact = (page: PublicPage) =>
  Array.isReadonlyArrayNonEmpty(Object.keys(page.contact));

const PersistedChatState = Schema.Struct({
  turns: Schema.Array(Turn),
  draft: Schema.String,
});

const interruptedReason = 'The page left before the answer finished. Try again.';

const safeStorageRead = Option.liftThrowable((storage: BrowserSessionStorage) => storage.read());
const safeStorageWrite = Option.liftThrowable(
  (storage: BrowserSessionStorage, serialized: string) => {
    storage.write(serialized);
  },
);

const maxPersistedTurns = PublicChatContract.publicChatLimits.questions * 2;

function boundTurns(turns: ReadonlyArray<Turn>): ReadonlyArray<Turn> {
  if (turns.length <= maxPersistedTurns) {
    return turns;
  }
  const dropCount = turns.length - maxPersistedTurns;
  let dropped = 0;
  const trimmed = turns.filter((turn) => {
    if (dropped < dropCount && turn.state === 'failed') {
      dropped += 1;
      return false;
    }
    return true;
  });
  return trimmed.slice(-maxPersistedTurns);
}

function readPersistedChat(storage: BrowserSessionStorage | undefined): {
  readonly turns: ReadonlyArray<Turn>;
  readonly draft: string;
} {
  if (!storage) {
    return { turns: [], draft: '' };
  }
  const rawOption = safeStorageRead(storage);
  const raw = Option.isSome(rawOption) ? rawOption.value : null;
  if (!raw) {
    return { turns: [], draft: '' };
  }
  const decoded = Schema.decodeUnknownOption(Schema.fromJsonString(PersistedChatState))(raw);
  if (Option.isNone(decoded)) {
    return { turns: [], draft: '' };
  }
  const failedState: typeof TurnState.Type = 'failed';
  const normalized: ReadonlyArray<Turn> = decoded.value.turns.map((turn, index) =>
    turn.state === 'waiting' || turn.state === 'streaming'
      ? {
          ...turn,
          id: index,
          answer: '',
          state: failedState,
          reason: interruptedReason,
        }
      : { ...turn, id: index },
  );
  const turns: ReadonlyArray<Turn> = boundTurns(normalized).map((turn, index) => ({
    ...turn,
    id: index,
  }));
  return { turns, draft: decoded.value.draft };
}

function writePersistedChat(
  storage: BrowserSessionStorage | undefined,
  turns: ReadonlyArray<Turn>,
  draft: string,
): void {
  if (!storage) {
    return;
  }
  const bounded = boundTurns(turns).map((turn, index) => ({ ...turn, id: index }));
  safeStorageWrite(storage, JSON.stringify({ turns: bounded, draft }));
}

const earlierTurns = (turns: ReadonlyArray<Turn>): ReadonlyArray<ChatTurn> =>
  turns
    .filter((turn) => turn.state === 'known' || turn.state === 'unknown')
    .map((turn) => ({
      question: turn.question,
      answer: turn.answer.slice(0, PublicChatContract.publicChatLimits.answer),
    }));

type ActiveAnchor = {
  readonly turnId: number;
  observedMaxScrollTop: number;
  observer: ResizeObserver | null;
};

let activeAnchor: ActiveAnchor | null = null;

function stopActiveAnchor(turnId?: number): void {
  if (!activeAnchor || (turnId !== undefined && activeAnchor.turnId !== turnId)) {
    return;
  }
  activeAnchor.observer?.disconnect();
  activeAnchor = null;
}

function alignTurnToTop(anchor: ActiveAnchor): void {
  if (activeAnchor !== anchor || globalThis.document === undefined) {
    return;
  }
  const scroller = globalThis.document.querySelector<HTMLElement>('#public-chat-scroll');
  const turnElement = globalThis.document.querySelector<HTMLElement>(
    `[data-turn-id="${anchor.turnId}"]`,
  );
  if (!scroller || !turnElement) {
    return;
  }
  if (scroller.scrollTop + 4 < anchor.observedMaxScrollTop) {
    stopActiveAnchor(anchor.turnId);
    return;
  }
  if (scroller.scrollTop > anchor.observedMaxScrollTop) {
    anchor.observedMaxScrollTop = scroller.scrollTop;
  }
  const scrollerTop = scroller.getBoundingClientRect().top;
  const desiredOffset = 16;
  const delta = turnElement.getBoundingClientRect().top - (scrollerTop + desiredOffset);
  if (delta <= 4) {
    stopActiveAnchor(anchor.turnId);
    return;
  }
  const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  const nextTop = Math.min(maxScroll, Math.max(0, scroller.scrollTop + delta));
  if (nextTop > scroller.scrollTop) {
    scroller.scrollTo({ top: nextTop, behavior: 'auto' });
    if (scroller.scrollTop > anchor.observedMaxScrollTop) {
      anchor.observedMaxScrollTop = scroller.scrollTop;
    }
  }
  if (turnElement.getBoundingClientRect().top - (scrollerTop + desiredOffset) <= 4) {
    stopActiveAnchor(anchor.turnId);
  }
}

function attachTurnObserver(anchor: ActiveAnchor, attemptsLeft: number): void {
  if (activeAnchor !== anchor || globalThis.document === undefined) {
    return;
  }
  const turnElement = globalThis.document.querySelector<HTMLElement>(
    `[data-turn-id="${anchor.turnId}"]`,
  );
  if (!turnElement) {
    if (attemptsLeft > 0 && typeof globalThis.requestAnimationFrame === 'function') {
      globalThis.requestAnimationFrame(() => attachTurnObserver(anchor, attemptsLeft - 1));
    }
    return;
  }
  alignTurnToTop(anchor);
  if (activeAnchor !== anchor || globalThis.ResizeObserver === undefined) {
    return;
  }
  const observer = new globalThis.ResizeObserver(() => {
    alignTurnToTop(anchor);
  });
  anchor.observer = observer;
  observer.observe(turnElement);
}

function releaseTurnAnchorAfterPaint(turnId: number): void {
  if (typeof globalThis.requestAnimationFrame !== 'function') {
    stopActiveAnchor(turnId);
    return;
  }
  globalThis.requestAnimationFrame(() => {
    globalThis.requestAnimationFrame(() => {
      if (activeAnchor?.turnId === turnId) {
        alignTurnToTop(activeAnchor);
        stopActiveAnchor(turnId);
      }
    });
  });
}

function beginTurnAnchor(turnId: number) {
  stopActiveAnchor();
  if (typeof globalThis.requestAnimationFrame !== 'function') {
    return;
  }
  const initialTop =
    globalThis.document === undefined
      ? 0
      : (globalThis.document.querySelector<HTMLElement>('#public-chat-scroll')?.scrollTop ?? 0);
  const anchor: ActiveAnchor = {
    turnId,
    observedMaxScrollTop: initialTop,
    observer: null,
  };
  activeAnchor = anchor;
  globalThis.requestAnimationFrame(() => attachTurnObserver(anchor, 4));
  if (globalThis.matchMedia?.('(pointer: fine)').matches ?? false) {
    globalThis.requestAnimationFrame(() => {
      globalThis.document
        ?.querySelector<HTMLTextAreaElement>('#public-chat-thread-input')
        ?.focus({ preventScroll: true });
    });
  }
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
    attempt: Schema.Int,
  }),
  message: ChatMessage,
};

const component = Component.define(definition);

export function makePublicChatLogic(askChat: AskPublicChat, storage?: BrowserSessionStorage) {
  return {
    init: component.init(({ props }) => {
      const restored = readPersistedChat(storage);
      return {
        page: props.page,
        turns: restored.turns,
        draft: restored.draft,
        attempt: 0,
      };
    }),
    update: {
      DraftChanged: (
        $: Update<typeof component>,
        { text: draft }: typeof ChatMessage.cases.DraftChanged.Type,
      ) => {
        writePersistedChat(storage, $.model.turns, draft);
        return $.evolve({ draft });
      },
      AskSubmitted: (
        $: Update<typeof component>,
        { question }: typeof ChatMessage.cases.AskSubmitted.Type,
      ) => {
        const trimmed = question.trim();
        const busy = $.model.turns.some(
          (turn) => turn.state === 'waiting' || turn.state === 'streaming',
        );
        const answered = $.model.turns.filter((turn) => turn.state !== 'failed');
        const full = answered.length >= PublicChatContract.publicChatLimits.questions;
        if (!trimmed || busy || full) {
          return $;
        }
        const nextId = $.model.turns.length;
        const turns: ReadonlyArray<Turn> = [
          ...$.model.turns,
          {
            id: nextId,
            question: trimmed,
            answer: '',
            state: 'waiting',
            reason: '',
          },
        ];
        writePersistedChat(storage, turns, '');
        beginTurnAnchor(nextId);
        return $.evolve({
          draft: '',
          turns,
          attempt: $.model.attempt + 1,
        });
      },
      RetryTurn: ($: Update<typeof component>, { id }: typeof ChatMessage.cases.RetryTurn.Type) => {
        const busy = $.model.turns.some(
          (turn) => turn.state === 'waiting' || turn.state === 'streaming',
        );
        const answered = $.model.turns.filter((turn) => turn.state !== 'failed');
        const full = answered.length >= PublicChatContract.publicChatLimits.questions;
        const target = $.model.turns.find((turn) => turn.id === id && turn.state === 'failed');
        if (!target || busy || full) {
          return $;
        }
        const turns: ReadonlyArray<Turn> = $.model.turns.map((turn) =>
          turn.id === id ? { ...turn, answer: '', state: 'waiting', reason: '' } : turn,
        );
        writePersistedChat(storage, turns, $.model.draft);
        beginTurnAnchor(id);
        return $.evolve({
          turns,
          attempt: $.model.attempt + 1,
        });
      },
      ChunkReceived: (
        $: Update<typeof component>,
        { id, text: chunk }: typeof ChatMessage.cases.ChunkReceived.Type,
      ) => {
        if (activeAnchor?.turnId === id) {
          alignTurnToTop(activeAnchor);
        }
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
        const turns: ReadonlyArray<Turn> = $.model.turns.map((turn) =>
          turn.id === id ? { ...turn, state: known ? 'known' : 'unknown' } : turn,
        );
        writePersistedChat(storage, turns, $.model.draft);
        if (activeAnchor?.turnId === id) {
          releaseTurnAnchorAfterPaint(id);
        }
        return $.evolve({ turns });
      },
      TurnFailed: (
        $: Update<typeof component>,
        { id, reason }: typeof ChatMessage.cases.TurnFailed.Type,
      ) => {
        const turns: ReadonlyArray<Turn> = $.model.turns.map((turn) =>
          turn.id === id ? { ...turn, state: 'failed', reason } : turn,
        );
        writePersistedChat(storage, turns, $.model.draft);
        if (activeAnchor?.turnId === id) {
          releaseTurnAnchorAfterPaint(id);
        }
        return $.evolve({ turns });
      },
    },
    subscriptions: component.subscriptions(({ model }) => {
      const pendingIndex = model.turns.findIndex(
        (turn) => turn.state === 'waiting' || turn.state === 'streaming',
      );
      const pending = pendingIndex === -1 ? undefined : model.turns[pendingIndex];
      if (!pending) {
        return [];
      }
      const earlier = earlierTurns(model.turns.slice(0, pendingIndex));
      return [
        Subscription.make(
          `public-chat-turn-${pending.id}-${model.attempt}`,
          streamAnswer(askChat, pending.id, pending.question, earlier),
        ),
      ];
    }),
  };
}
