import '@/global.css';
import * as ChatScreen from '@features/public-page/model/public-chat-screen';
import * as PublicChat from '@features/public-page/web/public-chat';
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
