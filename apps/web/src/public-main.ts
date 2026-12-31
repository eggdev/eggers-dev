import '@/global.css';
import * as ChatScreen from '@features/public-page/model/public-chat-screen';
import * as ReferencesScreen from '@features/public-page/model/public-references-screen';
import * as PublicChat from '@features/public-page/web/public-chat';
import * as PublicReferences from '@features/public-page/web/public-references';
import { Effect, Layer, Option, Schema } from 'effect';
import { BrowserHost } from 'effect/ui/html';

import * as AskPublicChat from '@/lib/public-page/ask-public-chat';

const HistoryEnvelope = Schema.Record(Schema.String, Schema.Unknown);
const historyMirror = new Map<string, string>();
let flushTimer: ReturnType<typeof globalThis.setTimeout> | undefined;

const safeReplaceState = Option.liftThrowable((next: globalThis.Record<string, unknown>) => {
  globalThis.history.replaceState(next, '');
});

function currentHistoryRecord(): globalThis.Record<string, unknown> {
  const decoded = Schema.decodeUnknownOption(HistoryEnvelope)(globalThis.history.state);
  return Option.isSome(decoded) ? decoded.value : {};
}

function flushHistoryStorage(): boolean {
  if (flushTimer !== undefined) {
    globalThis.clearTimeout(flushTimer);
    flushTimer = undefined;
  }
  if (historyMirror.size === 0) {
    return true;
  }
  return Option.isSome(
    safeReplaceState({
      ...currentHistoryRecord(),
      ...Object.fromEntries(historyMirror),
    }),
  );
}

function scheduleHistoryRetry(): void {
  if (flushTimer !== undefined) {
    return;
  }
  flushTimer = globalThis.setTimeout(() => {
    flushTimer = undefined;
    if (!flushHistoryStorage()) {
      scheduleHistoryRetry();
    }
  }, 1000);
}

function makeHistoryStorage(key: string): ChatScreen.BrowserSessionStorage {
  return {
    read: () => {
      const mirrored = historyMirror.get(key);
      if (mirrored !== undefined) {
        return mirrored;
      }
      const value = currentHistoryRecord()[key];
      if (typeof value === 'string') {
        historyMirror.set(key, value);
        return value;
      }
      return null;
    },
    write: (value) => {
      historyMirror.set(key, value);
      if (!flushHistoryStorage()) {
        scheduleHistoryRetry();
      }
    },
  };
}

function bindHeaderDisclosures(): void {
  globalThis.addEventListener('pagehide', () => {
    flushHistoryStorage();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') {
      return;
    }
    const openMenus = document.querySelectorAll<HTMLDetailsElement>('header details[open]');
    if (openMenus.length === 0) {
      return;
    }
    event.preventDefault();
    for (const details of openMenus) {
      details.open = false;
      details.querySelector('summary')?.focus({ preventScroll: true });
    }
  });
}

bindHeaderDisclosures();

const dataElement = document.querySelector('#public-page-data');
const mountElement = document.querySelector('#public-chat-root');

if (dataElement?.textContent && mountElement) {
  const decoded = Schema.decodeUnknownOption(Schema.fromJsonString(ChatScreen.PublicPageSchema))(
    dataElement.textContent,
  );
  if (Option.isSome(decoded) && decoded.value.chat) {
    mountElement.textContent = '';
    const island = PublicChat.makePublicChatIsland(
      AskPublicChat.askPublicChat,
      makeHistoryStorage('eggers:public-chat:v1'),
    );
    const main = BrowserHost.mount(island, Effect.succeed({ page: decoded.value }), mountElement);
    Layer.launch(main).pipe(Effect.runFork);
    if (globalThis.matchMedia?.('(pointer: fine)').matches) {
      globalThis.requestAnimationFrame(() => {
        document
          .querySelector<HTMLTextAreaElement>('#public-chat-home-input')
          ?.focus({ preventScroll: true });
      });
    }
  }
}

const refsDataElement = document.querySelector('#public-references-data');
const refsMountElement = document.querySelector('#public-references-root');

if (refsDataElement?.textContent && refsMountElement) {
  const decoded = Schema.decodeUnknownOption(
    Schema.fromJsonString(ReferencesScreen.PublicReferencesPageSchema),
  )(refsDataElement.textContent);
  if (Option.isSome(decoded)) {
    refsMountElement.textContent = '';
    const island = PublicReferences.makePublicReferencesIsland(
      AskPublicChat.submitIntroductionRequest,
      makeHistoryStorage('eggers:public-references:v1'),
    );
    const main = BrowserHost.mount(
      island,
      Effect.succeed({ page: decoded.value }),
      refsMountElement,
    );
    Layer.launch(main).pipe(Effect.runFork);
  }
}
