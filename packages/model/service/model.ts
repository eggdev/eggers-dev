import type { ModelFailed } from '@repo/model/types/model-failed';
import type { Effect, Option, Stream } from 'effect';
import { Context } from 'effect';

/** The one model the product calls: Claude Haiku 5.5. Decision 0007 records the choice. */
export const modelId = 'claude-haiku-5-5';

/** How much the model thinks before it answers. Thinking is adaptive on this model. */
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
  readonly schema: Readonly<Record<string, unknown>>;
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
 * The model, on the server only. `connected` is false when no key is set;
 * then `ask` and `chat` fail with `not-connected` and call nothing. `chat`
 * streams the pieces of a reply as the model writes them. It fails at the
 * end when the model stopped for a reason other than the end of its turn, so
 * a reply cut off at its limit, or refused, is never taken as whole. The live Layer is
 * in `runtime/claude.server.ts`, and `testing/model.ts` gives a scripted fake,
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
