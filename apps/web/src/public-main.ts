import '@/global.css';
import * as ChatScreen from '@features/public-page/model/public-chat-screen';
import * as ReferencesScreen from '@features/public-page/model/public-references-screen';
import * as PublicChat from '@features/public-page/web/public-chat';
import * as PublicReferences from '@features/public-page/web/public-references';
import { Effect, Layer, Option, Schema } from 'effect';
import { BrowserHost } from 'effect/ui/html';

import * as AskPublicChat from '@/lib/public-page/ask-public-chat';

const dataElement = document.querySelector('#public-page-data');
const mountElement = document.querySelector('#public-chat-root');

if (dataElement?.textContent && mountElement) {
  const decoded = Schema.decodeUnknownOption(Schema.fromJsonString(ChatScreen.PublicPageSchema))(
    dataElement.textContent,
  );
  if (Option.isSome(decoded) && decoded.value.chat) {
    mountElement.textContent = '';
    const island = PublicChat.makePublicChatIsland(AskPublicChat.askPublicChat);
    const main = BrowserHost.mount(island, Effect.succeed({ page: decoded.value }), mountElement);
    Layer.launch(main).pipe(Effect.runFork);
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
    );
    const main = BrowserHost.mount(
      island,
      Effect.succeed({ page: decoded.value }),
      refsMountElement,
    );
    Layer.launch(main).pipe(Effect.runFork);
  }
}
