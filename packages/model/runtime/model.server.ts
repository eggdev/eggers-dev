import { modelProvider } from '@repo/model/config/model';
import { ClaudeLive } from '@repo/model/runtime/claude.server';
import { WorkersAiLive } from '@repo/model/runtime/workers-ai.server';
import { Model } from '@repo/model/service/model';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Effect, Layer, Stream } from 'effect';

const off = new ModelFailed({ problem: 'not-connected', detail: 'MODEL_PROVIDER is off.' });
const ModelOff = Layer.succeed(Model)({
  connected: false,
  ask: () => Effect.fail(off),
  chat: () => Stream.fail(off),
});

/** The live model, from `MODEL_PROVIDER`: Workers AI by default, Claude with `anthropic`, none with `off`. */
export const ModelLive = Layer.unwrap(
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
