import * as Chat from '@repo/chat/contract/chat';
import type { PublicChatEvent } from '@repo/chat/contract/public-chat';
import type { TypeOf } from '@repo/sync/contract/fields';
import * as Http from '@repo/sync/ui/studio-http';
import { StudioHttpError } from '@repo/sync/ui/studio-http-error';
import { Context, Effect, Layer, Schema, Stream } from 'effect';

const status = Schema.Struct({ connected: Schema.Boolean });

const eventLine = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({ type: Schema.Literal('text'), text: Schema.String }),
    Schema.Struct({ type: Schema.Literal('done'), known: Schema.Boolean }),
    Schema.Struct({ type: Schema.Literal('failed'), reason: Schema.String }),
  ]),
);

const decodeEvent = Schema.decodeUnknownEffect(eventLine);
const invalidAnswer = () =>
  new StudioHttpError({ status: 502, message: 'The public chat returned an invalid answer.' });

function eventsOf(response: Response): Stream.Stream<PublicChatEvent, StudioHttpError> {
  const { body } = response;
  if (!body) {
    return Stream.fail(invalidAnswer());
  }
  return Stream.fromReadableStream({ evaluate: () => body, onError: invalidAnswer }).pipe(
    Stream.decodeText,
    Stream.splitLines,
    Stream.filter((line) => line.trim() !== ''),
    Stream.mapEffect((line) => Effect.mapError(decodeEvent(line), invalidAnswer)),
  );
}

type Service = {
  readonly ask: (
    input: TypeOf<typeof Chat.publicQuestionFields>,
    signal?: AbortSignal,
  ) => Stream.Stream<PublicChatEvent, StudioHttpError>;
  readonly readStatus: () => Effect.Effect<{ readonly connected: boolean }, StudioHttpError>;
};

export class PublicChatClient extends Context.Service<PublicChatClient, Service>()(
  'chat/PublicChatClient',
) {
  static readonly layer: Layer.Layer<PublicChatClient, never, Http.StudioHttp> = Layer.effect(
    PublicChatClient,
    Effect.map(Http.StudioHttp, (http) => ({
      ask: (input, signal) =>
        Stream.unwrap(Effect.map(http.postStream(Chat.askPublic.path, input, signal), eventsOf)),
      readStatus: () => http.getJson(Chat.askPublic.path, status),
    })),
  );
}
