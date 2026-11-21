import { Model } from '@repo/model/service/model';
import type { ModelRequest, ModelUsage } from '@repo/model/service/model';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Layer, Option } from 'effect';

/**
 * A scripted model for tests. Each call takes the next answer of the script:
 * JSON that the request decodes, or a problem. A call past the end of the
 * script fails as `unreadable`, so a test sees an extra call. The fake keeps
 * each request, so a test can read the prompt and count the calls. No test
 * calls the API.
 */
type ScriptedAnswer = { readonly json: unknown } | { readonly problem: ModelProblem };

export type FakeModel = {
  /** Adds answers to the end of the script. */
  readonly answer: (...answers: ReadonlyArray<ScriptedAnswer>) => void;
  /** Each request the model got, in order. */
  readonly requests: Array<ModelRequest<unknown>>;
  readonly layer: Layer.Layer<Model>;
};

const usage: ModelUsage = {
  inputTokens: 900,
  outputTokens: 120,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

/** A connected fake model, with an empty script. */
export function fakeModel(): FakeModel {
  const script: Array<ScriptedAnswer> = [];
  const requests: Array<ModelRequest<unknown>> = [];
  return {
    answer: (...answers) => {
      script.push(...answers);
    },
    requests,
    layer: Layer.succeed(Model)({
      connected: true,
      ask: <A>(request: ModelRequest<A>) =>
        Effect.suspend(() => {
          requests.push(request);
          const next = script.shift();
          if (!next) {
            return Effect.fail(
              new ModelFailed({ problem: 'unreadable', detail: 'No answer left in the script.' }),
            );
          }
          if ('problem' in next) {
            return Effect.fail(
              new ModelFailed({ problem: next.problem, detail: 'A scripted failure.' }),
            );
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
export const ModelNotConnected = Layer.succeed(Model)({
  connected: false,
  ask: () =>
    Effect.fail(new ModelFailed({ problem: 'not-connected', detail: 'No key in this test.' })),
});
