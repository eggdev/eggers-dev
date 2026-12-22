import * as ModelConfig from '@repo/model/config/model';
import * as ClaudeServer from '@repo/model/runtime/claude.server';
import * as WorkersAiServer from '@repo/model/runtime/workers-ai.server';
import * as ModelService from '@repo/model/service/model';
import { ModelProvider } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Effect, Layer, Stream } from 'effect';

const off = new ModelFailed({ problem: 'not-connected', detail: 'MODEL_PROVIDER is off.' });
const ProviderOff = Layer.succeed(ModelProvider)({
  connected: false,
  hold: Spend.workersAiHold,
  ask: () => Effect.fail(off),
  chat: () => Stream.fail(off),
});

/** The provider that `MODEL_PROVIDER` names: Workers AI by default, Claude with `anthropic`, none with `off`. */
const ProviderLive = Layer.unwrap(
  ModelConfig.modelProvider.pipe(
    Effect.map((provider) => {
      if (provider === 'anthropic') {
        return ClaudeServer.ClaudeLive;
      }
      if (provider === 'off') {
        return ProviderOff;
      }
      return WorkersAiServer.WorkersAiLive;
    }),
  ),
);

/**
 * The live model: the provider of `MODEL_PROVIDER`, behind the monthly
 * budget of `ModelSpend`. Each call holds its worst case there before it
 * runs, and settles to what it cost.
 */
export const ModelLive = Layer.effect(ModelService.Model)(
  Effect.gen(function* () {
    return Spend.budgeted(yield* ModelProvider, yield* Spend.ModelSpend);
  }),
).pipe(Layer.provide(ProviderLive));
