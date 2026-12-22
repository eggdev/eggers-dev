import * as ModelConfig from '@repo/model/config/model';
import * as ClaudeServer from '@repo/model/runtime/claude.server';
import * as GoogleServer from '@repo/model/runtime/google.server';
import * as WorkersAiServer from '@repo/model/runtime/workers-ai.server';
import * as ModelService from '@repo/model/service/model';
import type { ModelRequest } from '@repo/model/service/model';
import { ModelProvider } from '@repo/model/service/provider';
import type { Provider } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Layer, Stream } from 'effect';

const off = new ModelFailed({ problem: 'not-connected', detail: 'MODEL_PROVIDER is off.' });
const ProviderOff = Layer.succeed(ModelProvider)({
  connected: false,
  hold: Spend.workersAiHold,
  ask: () => Effect.fail(off),
  chat: () => Stream.fail(off),
});

const fallbackProblems = new Set<ModelProblem>(['busy', 'no-answer', 'not-connected']);

const maxHold = (a: Provider['hold'], b: Provider['hold']): Provider['hold'] => ({
  perMillionInput: Math.max(a.perMillionInput, b.perMillionInput),
  perMillionOutput: Math.max(a.perMillionOutput, b.perMillionOutput),
});

function catchAskFallback<A>(
  fallback: Provider,
  request: ModelRequest<A>,
  charge: Parameters<Provider['ask']>[1],
) {
  return (error: ModelFailed) =>
    fallbackProblems.has(error.problem) ? fallback.ask(request, charge) : Effect.fail(error);
}

function catchChatFallback(
  fallback: Provider,
  request: Parameters<Provider['chat']>[0],
  charge: Parameters<Provider['chat']>[1],
  hasEmitted: () => boolean,
) {
  return (error: ModelFailed) =>
    !hasEmitted() && fallbackProblems.has(error.problem)
      ? fallback.chat(request, charge)
      : Stream.fail(error);
}

/**
 * Wraps a primary provider with an optional fallback provider (Google Gemini).
 * Falls back only on availability failures (`busy`, `no-answer`, `not-connected`)
 * and, for streaming chat, only before any text chunk has been emitted. Holds the
 * max of both providers' worst-case prices so the monthly budget always covers either.
 */
export function withFallback(primary: Provider, fallback: Provider): Provider {
  if (!fallback.connected) {
    return primary;
  }
  return {
    connected: true,
    hold: primary.connected ? maxHold(primary.hold, fallback.hold) : fallback.hold,
    ask: (request, charge) =>
      primary.connected
        ? primary
            .ask(request, charge)
            .pipe(Effect.catchTag('ModelFailed', catchAskFallback(fallback, request, charge)))
        : fallback.ask(request, charge),
    chat: (request, charge) =>
      Stream.suspend(() => {
        if (!primary.connected) {
          return fallback.chat(request, charge);
        }
        let emitted = false;
        return primary.chat(request, charge).pipe(
          Stream.tap(() =>
            Effect.sync(() => {
              emitted = true;
            }),
          ),
          Stream.catchTag(
            'ModelFailed',
            catchChatFallback(fallback, request, charge, () => emitted),
          ),
        );
      }),
  };
}

function primaryLayerFor(provider: 'workers-ai' | 'anthropic' | 'google' | 'off') {
  if (provider === 'anthropic') {
    return ClaudeServer.ClaudeLive;
  }
  if (provider === 'google') {
    return GoogleServer.GoogleLive;
  }
  if (provider === 'off') {
    return ProviderOff;
  }
  return WorkersAiServer.WorkersAiLive;
}

/**
 * The provider that `MODEL_PROVIDER` names, backed automatically by Google Gemini
 * when `GEMINI_API_KEY` or `GOOGLE_API_KEY` is set and fallback is not `off`.
 */
const ProviderLive = Layer.unwrap(
  Effect.gen(function* () {
    const primaryKind = yield* ModelConfig.modelProvider;
    const fallbackKind = yield* ModelConfig.modelFallbackProvider;
    const primaryLayer = primaryLayerFor(primaryKind);
    if (primaryKind === 'off' || primaryKind === 'google' || fallbackKind === 'off') {
      return primaryLayer;
    }
    const google = GoogleServer.googleProviderOf(yield* GoogleServer.readGoogleOptions);
    if (!google.connected) {
      return primaryLayer;
    }
    return Layer.effect(ModelProvider)(
      Effect.map(ModelProvider, (primary) => withFallback(primary, google)),
    ).pipe(Layer.provide(primaryLayer));
  }),
);

/**
 * The live model: the provider of `MODEL_PROVIDER` (with optional Google Gemini
 * fallback), behind the monthly budget of `ModelSpend`. Each call holds its
 * worst case there before it runs, and settles to what it cost.
 */
export const ModelLive = Layer.effect(ModelService.Model)(
  Effect.gen(function* () {
    return Spend.budgeted(yield* ModelProvider, yield* Spend.ModelSpend);
  }),
).pipe(Layer.provide(ProviderLive));
