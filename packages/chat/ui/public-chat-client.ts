import * as Chat from '@repo/chat/contract/chat';
import * as Http from '@repo/sync/ui/studio-http';
import type { StudioHttpError } from '@repo/sync/ui/studio-http-error';
import { Context, Effect, Layer, Schema } from 'effect';

const status = Schema.Struct({ connected: Schema.Boolean });

type Service = {
  readonly readStatus: () => Effect.Effect<{ readonly connected: boolean }, StudioHttpError>;
};

export class PublicChatClient extends Context.Service<PublicChatClient, Service>()(
  'chat/PublicChatClient',
) {
  static readonly layer: Layer.Layer<PublicChatClient, never, Http.StudioHttp> = Layer.effect(
    PublicChatClient,
    Effect.map(Http.StudioHttp, (http) => ({
      readStatus: () => http.getJson(Chat.askPublic.path, status),
    })),
  );
}
