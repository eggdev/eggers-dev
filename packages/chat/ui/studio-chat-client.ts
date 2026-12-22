import * as Chat from '@repo/chat/contract/chat';
import * as StudioChat from '@repo/chat/contract/studio-chat';
import * as Http from '@repo/sync/ui/studio-http';
import type { StudioHttpError } from '@repo/sync/ui/studio-http-error';
import { Context, Effect, Layer, Schema } from 'effect';

const updates = Schema.Struct({
  howIWork: Schema.optionalKey(Schema.String),
  targetProblems: Schema.optionalKey(Schema.String),
  careerDirection: Schema.optionalKey(Schema.String),
  workPace: Schema.optionalKey(Schema.String),
  targetStages: Schema.optionalKey(Schema.Array(Schema.Literals(StudioChat.chatCompanyStages))),
  priorities: Schema.optionalKey(Schema.Array(Schema.Literals(StudioChat.chatCareerPriorities))),
});

const studioAnswer = Schema.Struct({
  reply: Schema.String,
  add: Schema.Array(
    Schema.Struct({ projectId: Schema.String, projectName: Schema.String, text: Schema.String }),
  ),
  correct: Schema.Array(
    Schema.Struct({
      factId: Schema.String,
      projectName: Schema.String,
      before: Schema.String,
      text: Schema.String,
    }),
  ),
  job: Schema.NullOr(Schema.Struct({ title: Schema.String, company: Schema.String })),
  updates: Schema.optionalKey(updates),
});

const modelSpend = Schema.Struct({
  spentUsd: Schema.Finite,
  budgetUsd: Schema.Finite,
  resetsOn: Schema.String,
  refused: Schema.Boolean,
});

type Service = {
  readonly ask: (
    input: Chat.StudioChatInput,
  ) => Effect.Effect<StudioChat.StudioAnswer, StudioHttpError>;
  readonly readSpend: () => Effect.Effect<Chat.ModelSpendBody, StudioHttpError>;
};

export class StudioChatClient extends Context.Service<StudioChatClient, Service>()(
  'chat/StudioChatClient',
) {
  static readonly layer: Layer.Layer<StudioChatClient, never, Http.StudioHttp> = Layer.effect(
    StudioChatClient,
    Effect.map(Http.StudioHttp, (http) => ({
      ask: (input) => http.postJson(Chat.askStudio.path, input, studioAnswer),
      readSpend: () => http.getJson(Chat.readModelSpend.path, modelSpend),
    })),
  );
}
