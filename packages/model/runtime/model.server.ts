import { modelProvider } from '@repo/model/config/model';
import { ClaudeLive } from '@repo/model/runtime/claude.server';
import { WorkersAiLive } from '@repo/model/runtime/workers-ai.server';
import { Model } from '@repo/model/service/model';
import { ModelSpend, budgeted } from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Effect, Layer, Stream } from 'effect';

const off = new ModelFailed({ problem: 'not-connected', detail: 'MODEL_PROVIDER is off.' });
const ModelOff = Layer.succeed(Model)({
  connected: false,
  ask: () => Effect.fail(off),
  chat: () => Stream.fail(off),
});

/** The provider that `MODEL_PROVIDER` names: Workers AI by default, Claude with `anthropic`, none with `off`. */
const ProviderLive = Layer.unwrap(
  modelProvider.pipe(
    Effect.map((provider) => {
      switch (provider) {
        case 'anthropic': {
          return ClaudeLive;
        }
        case 'off': {
          return ModelOff;
        }
        default: {
          return WorkersAiLive;
        }
      }
    }),
  ),
);

/**
 * The live model: the provider of `MODEL_PROVIDER`, behind the monthly
 * budget of `ModelSpend`. Each provider records the cost of its calls there.
 */
export const ModelLive = Layer.effect(Model)(
  Effect.gen(function* () {
    return budgeted(yield* Model, yield* ModelSpend);
  }),
).pipe(Layer.provide(ProviderLive));
