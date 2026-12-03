import type { ModelAnswer, ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import type { HoldPrices } from '@repo/model/service/spend';
import type { ModelFailed } from '@repo/model/types/model-failed';
import { Context } from 'effect';
import type { Effect, Stream } from 'effect';

/**
 * Charges the whole cost of one call. A provider calls it only when it
 * knows that cost from the provider's own usage; a call it never charges
 * stays at its hold. See `budgeted` in `spend.ts`.
 */
export type Charge = (usd: number) => Effect.Effect<void>;

/** A provider of the model, before the budget: each call takes the `Charge` of that call. */
export type Provider = {
  readonly connected: boolean;
  /** The prices of the hold that each call of this provider takes before it runs. */
  readonly hold: HoldPrices;
  readonly ask: <A>(
    request: ModelRequest<A>,
    charge: Charge,
  ) => Effect.Effect<ModelAnswer<A>, ModelFailed>;
  readonly chat: (request: ModelChatRequest, charge: Charge) => Stream.Stream<string, ModelFailed>;
};

/** The provider that `MODEL_PROVIDER` names. `ModelLive` puts it behind the budget. */
export class ModelProvider extends Context.Service<ModelProvider, Provider>()(
  'model/ModelProvider',
) {}
