import * as ModelService from '@repo/model/service/model';
import type { ModelChatRequest, ModelRequest, ModelUsage } from '@repo/model/service/model';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Layer, Option, Stream } from 'effect';

/**
 * A scripted model for tests. Each call takes the next answer of the script.
 * An `ask` takes JSON that the request decodes, or a problem. A `chat` takes
 * text, which streams word by word, or a problem; `failsWith` fails the stream
 * after its text, as a reply cut off at its limit does. A call past the end
 * of the script fails as `unreadable`, so a test sees an extra call. The fake
 * keeps each request, so a test can read the prompt and count the calls. No
 * test calls the API.
 */
type ScriptedAnswer =
  | { readonly json: unknown }
  | { readonly text: string; readonly failsWith?: ModelProblem }
  | { readonly problem: ModelProblem };

export type FakeModel = {
  /** Adds answers to the end of the script. */
  readonly answer: (...answers: ReadonlyArray<ScriptedAnswer>) => void;
  /** Each request for a structured answer that the model got, in order. */
  readonly requests: ModelRequest<unknown>[];
  /** Each talk that the model got, in order. */
  readonly chats: ModelChatRequest[];
  readonly layer: Layer.Layer<ModelService.Model>;
};

const usage: ModelUsage = {
  inputTokens: 900,
  outputTokens: 120,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

const scripted = (problem: ModelProblem, detail: string) => new ModelFailed({ problem, detail });

/** The words of a text with the space after each, so the pieces join to the text again. */
const piecesOf = (text: string) => text.match(/\S+\s*|\s+/gu) ?? [];

/** A connected fake model, with an empty script. */
export function fakeModel(): FakeModel {
  const script: ScriptedAnswer[] = [];
  const requests: ModelRequest<unknown>[] = [];
  const chats: ModelChatRequest[] = [];
  return {
    answer: (...answers) => {
      script.push(...answers);
    },
    requests,
    chats,
    layer: Layer.succeed(ModelService.Model)({
      chat: (request) =>
        Stream.suspend(() => {
          chats.push(request);
          const next = script.shift();
          if (!next) {
            return Stream.fail(scripted('unreadable', 'No answer left in the script.'));
          }
          if ('problem' in next) {
            return Stream.fail(scripted(next.problem, 'A scripted failure.'));
          }
          if (!('text' in next)) {
            return Stream.fail(scripted('unreadable', 'The scripted answer is not text.'));
          }
          const text = Stream.fromIterable(piecesOf(next.text));
          return next.failsWith
            ? Stream.concat(text, Stream.fail(scripted(next.failsWith, 'A scripted failure.')))
            : text;
        }),
      connected: true,
      ask: <A>(request: ModelRequest<A>) =>
        Effect.suspend(() => {
          requests.push(request);
          const next = script.shift();
          if (!next) {
            return Effect.fail(
              new ModelFailed({
                problem: 'unreadable',
                detail: 'No answer left in the script.',
              }),
            );
          }
          if ('problem' in next) {
            return Effect.fail(
              new ModelFailed({
                problem: next.problem,
                detail: 'A scripted failure.',
              }),
            );
          }
          if (!('json' in next)) {
            return Effect.fail(scripted('unreadable', 'The scripted answer is not JSON.'));
          }
          return Option.match(request.decode(next.json), {
            onNone: () =>
              Effect.fail(
                new ModelFailed({
                  problem: 'unreadable',
                  detail: 'The scripted answer does not decode.',
                }),
              ),
            onSome: (output) => Effect.succeed({ output, usage }),
          });
        }),
    }),
  };
}

/** The model with no key: not connected. Each call fails, and none is made. */
export const ModelNotConnected = Layer.succeed(ModelService.Model)({
  connected: false,
  chat: () => Stream.fail(scripted('not-connected', 'No key in this test.')),
  ask: () =>
    Effect.fail(
      new ModelFailed({
        problem: 'not-connected',
        detail: 'No key in this test.',
      }),
    ),
});
