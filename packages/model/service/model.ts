import type { ModelFailed } from '@repo/model/types/model-failed';
import type { Effect, Option, Stream } from 'effect';
import { Context } from 'effect';

/** The default model: DeepSeek V4.1 Flash on Workers AI. Decision 0014 records the choice. */
export const workersAiModel = '@cf/deepseek-ai/deepseek-v4.1-flash-1017';

/**
 * The prices of `workersAiModel`, in US dollars. Workers AI bills neurons;
 * an answer that names its neurons costs those, and one that does not costs
 * its tokens. The free neurons of each day are left out, so the monthly
 * budget errs high.
 */
export const workersAiPrices = {
  perThousandNeurons: 0.011,
  perMillionInput: 0.3,
  perMillionCachedInput: 0.006,
  perMillionOutput: 1.2,
} as const;

/** The model of the second provider, the Claude API, with `MODEL_PROVIDER=anthropic`. */
export const claudeModel = 'claude-haiku-5-5';

/**
 * The prices of `claudeModel`, in US dollars, at the dearer tier of a prompt
 * past 100,000 tokens, for every call: Claude is the second provider and off
 * by default, so the budget errs high rather than tracking the tier. A cache
 * read is a tenth of an input token, and a cache write a quarter more.
 */
export const claudePrices = {
  perMillionInput: 0.5,
  perMillionCacheRead: 0.05,
  perMillionCacheWrite: 0.625,
  perMillionOutput: 2.5,
} as const;

/** The default model of the Google Gemini fallback provider. */
export const googleModel = 'gemini-3.8-flash';

/**
 * The standard prices of `googleModel`, in US dollars per million tokens.
 * Uses the standard rate (effective Jan 2027) so the monthly budget errs high.
 */
export const googlePrices = {
  perMillionInput: 1.5,
  perMillionCachedInput: 0.15,
  perMillionOutput: 7.5,
} as const;

/** The default model of the self-hosted OpenAI-compatible provider (`MODEL_PROVIDER=openai`). */
export const openaiModel = 'muse-glimmer-1.5-30b';

/** Self-hosted OpenAI-compatible calls carry $0 per-token API spend. */
export const openaiPrices = {
  perMillionInput: 0,
  perMillionOutput: 0,
} as const;

/**
 * How much the model thinks before it answers. Claude reads it as its
 * effort, and Workers AI as `reasoning_effort`. Thinking counts in
 * `maxTokens` on both, so a limit leaves room for it.
 */
type Effort = 'low' | 'medium' | 'high';

/**
 * One request for a structured answer. The prompt has three parts, from the
 * most stable to the least, so that many requests in a row reuse a cached
 * prefix:
 *
 * - `instructions`: the system prompt, the same for every request of a feature;
 * - `context`: the owner's information, such as the bank, which changes
 *   seldom. A cache breakpoint follows it;
 * - `question`: the part that changes with each request, such as a posting.
 *
 * `schema` is the JSON schema of the answer, which the API holds the model
 * to. `decode` checks the parsed answer again and gives its type, or none.
 */
export type ModelRequest<A> = {
  readonly instructions: string;
  readonly context: string;
  readonly question: string;
  readonly schema: Readonly<globalThis.Record<string, unknown>>;
  readonly decode: (json: unknown) => Option.Option<A>;
  readonly maxTokens: number;
  readonly effort: Effort;
};

/** The tokens of one call, as the API counts them. They hold no text. */
export type ModelUsage = {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
};

export type ModelAnswer<A> = { readonly output: A; readonly usage: ModelUsage };

/** One earlier turn of a talk: what the person said, and what the model answered. */
type ModelTurn = { readonly said: string; readonly answer: string };

/**
 * One request for a reply in plain text, as a talk. The prompt keeps the
 * same cached prefix as `ModelRequest`: the instructions, then the context
 * with a cache breakpoint. The earlier turns follow, then `said`, the newest
 * message. The reply streams as text.
 */
export type ModelChatRequest = {
  readonly instructions: string;
  readonly context: string;
  readonly turns: ReadonlyArray<ModelTurn>;
  readonly said: string;
  readonly maxTokens: number;
  readonly effort: Effort;
};

/**
 * The model, on the server only. `connected` is false with no binding or key;
 * then `ask` and `chat` fail with `not-connected` and call nothing. `chat`
 * streams the pieces of a reply as the model writes them. It fails at the
 * end when the model stopped for a reason other than the end of its turn, so
 * a reply cut off at its limit, or refused, is never taken as whole. The live Layer is
 * in `runtime/model.server.ts`, and `testing/model.ts` gives a scripted fake,
 * so no test calls the API.
 */
export class Model extends Context.Service<
  Model,
  {
    readonly connected: boolean;
    readonly ask: <A>(request: ModelRequest<A>) => Effect.Effect<ModelAnswer<A>, ModelFailed>;
    readonly chat: (request: ModelChatRequest) => Stream.Stream<string, ModelFailed>;
  }
>()('model/Model') {}
