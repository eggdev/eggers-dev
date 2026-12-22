import { Context } from 'effect';

/** The options of one Workers AI call: the AI Gateway to go through, and the signal that cancels it. */
export type WorkersAiOptions = {
  readonly gateway?: { readonly id: string };
  readonly signal?: AbortSignal;
};

/** The part of the Worker's `AI` binding that the model calls. A test passes a fake one. */
export type WorkersAi = {
  readonly run: (
    model: string,
    inputs: Readonly<globalThis.Record<string, unknown>>,
    options?: WorkersAiOptions,
  ) => Promise<unknown>;
};

/**
 * The Worker's `AI` binding, which `apps/api/src/space.ts` provides. Effect
 * `Config` reads only strings, so it comes through this reference. With no
 * value, Workers AI is not connected.
 */
export const AiBinding = Context.Reference<WorkersAi | null>('model/AiBinding', {
  defaultValue: () => null,
});
