import Anthropic, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  BadRequestError,
  ContentTooLargeError,
  InternalServerError,
  NotFoundError,
  PaymentRequiredError,
  PermissionDeniedError,
  RateLimitError,
} from '@anthropic-ai/sdk';
import { modelSettings } from '@repo/model/config/model';
import { Model, modelId } from '@repo/model/service/model';
import type { ModelAnswer, ModelRequest, ModelUsage } from '@repo/model/service/model';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Effect, Layer, Option, Redacted } from 'effect';

/**
 * The live model: the Claude API through the official SDK. The SDK retries a
 * rate limit, an overload and a dropped connection by itself, twice, with a
 * growing wait. Nothing here logs a prompt or an answer: both hold the
 * owner's career information. A log line holds only counts and codes.
 */

/** How long one attempt may take before the SDK gives up on it. */
const attemptTimeout = 90_000;

/** The status of an API error, as a sentence for the log. */
const status = (error: APIError) => `The API answered ${error.status ?? 'nothing'}.`;

const failed = (problem: ModelFailed['problem'], detail: string) =>
  new ModelFailed({ problem, detail });

/**
 * The failure of an SDK error, from the most specific class to the least. A
 * timeout is a connection error, and each class with a status is an
 * `APIError`, so the order matters. The detail holds the status and the
 * error type only, never the message of the API.
 */
export function failureOf(error: unknown): ModelFailed {
  if (error instanceof AuthenticationError) {
    return failed('key-refused', status(error));
  }
  if (error instanceof PermissionDeniedError) {
    return failed('key-refused', status(error));
  }
  if (error instanceof PaymentRequiredError) {
    return failed('key-refused', status(error));
  }
  if (error instanceof NotFoundError) {
    return failed('rejected', `${status(error)} The model ${modelId} is not available.`);
  }
  if (error instanceof RateLimitError) {
    return failed('busy', status(error));
  }
  if (error instanceof BadRequestError) {
    return failed('rejected', status(error));
  }
  if (error instanceof ContentTooLargeError) {
    return failed('too-long', status(error));
  }
  if (error instanceof InternalServerError) {
    return failed(error.status === 529 ? 'busy' : 'no-answer', status(error));
  }
  if (error instanceof APIConnectionTimeoutError) {
    return failed('no-answer', 'The API did not answer in time.');
  }
  if (error instanceof APIConnectionError) {
    return failed('no-answer', 'The connection to the API failed.');
  }
  if (error instanceof APIError) {
    return failed('no-answer', status(error));
  }
  return failed('no-answer', 'The call to the API failed before an answer.');
}

/** The usage of a message, as counts only. */
function usageOf(message: Anthropic.Message): ModelUsage {
  return {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
  };
}

/**
 * Reads a message: the stop reason first, then the one text block, as JSON in
 * the shape of the request. A refusal and an answer cut off at its token limit
 * are failures with a plain reason. A thinking block may come first, so the
 * answer is found by its type, not by its place.
 */
export function readMessage<A>(
  message: Anthropic.Message,
  decode: ModelRequest<A>['decode'],
): Effect.Effect<ModelAnswer<A>, ModelFailed> {
  const stop = message.stop_reason;
  if (stop === 'refusal') {
    const category = message.stop_details?.category ?? 'none';
    return Effect.fail(failed('refused', `The model declined. Category: ${category}.`));
  }
  if (stop === 'max_tokens' || stop === 'model_context_window_exceeded') {
    return Effect.fail(failed('too-long', `The answer stopped at ${stop}.`));
  }
  if (stop !== 'end_turn' && stop !== 'stop_sequence') {
    return Effect.fail(failed('unreadable', `The answer stopped at ${stop ?? 'no reason'}.`));
  }
  const text = message.content.find((block) => block.type === 'text')?.text;
  if (text === undefined) {
    return Effect.fail(failed('unreadable', 'The answer held no text.'));
  }
  return Effect.try({
    try: (): unknown => JSON.parse(text),
    // The error of JSON.parse can quote the text, so it is not kept.
    catch: () => failed('unreadable', 'The answer was not JSON.'),
  }).pipe(
    Effect.flatMap((json) =>
      Option.match(decode(json), {
        onNone: () =>
          Effect.fail(failed('unreadable', 'The answer was not in the shape asked for.')),
        onSome: (output) => Effect.succeed({ output, usage: usageOf(message) }),
      }),
    ),
  );
}

/**
 * The body of one request. The order is the order of the cache: the
 * instructions, then the context with a breakpoint, then the question. No
 * sampling parameter and no thinking budget: thinking is adaptive on this
 * model, and `effort` sets how much it thinks.
 */
export function bodyOf<A>(request: ModelRequest<A>): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model: modelId,
    max_tokens: request.maxTokens,
    output_config: {
      effort: request.effort,
      format: { type: 'json_schema', schema: { ...request.schema } },
    },
    system: request.instructions,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: request.context, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: request.question },
        ],
      },
    ],
  };
}

/** The model with a client, or the model that is not connected. */
function modelWith(client: Anthropic | undefined) {
  return Layer.succeed(Model)({
    connected: client !== undefined,
    ask: (request) =>
      client === undefined
        ? Effect.fail(failed('not-connected', 'ANTHROPIC_API_KEY is not set.'))
        : Effect.tryPromise({
            try: (signal) => client.messages.create(bodyOf(request), { signal }),
            catch: failureOf,
          }).pipe(
            Effect.tap((message) =>
              Effect.logInfo('A model call ended', {
                model: modelId,
                stopReason: message.stop_reason,
                ...usageOf(message),
              }),
            ),
            Effect.flatMap((message) => readMessage(message, request.decode)),
            Effect.tapError(({ problem, detail }) =>
              Effect.logWarning('A model call failed', { model: modelId, problem, detail }),
            ),
          ),
  });
}

/**
 * The live model, from the environment. With no `ANTHROPIC_API_KEY` it is
 * not connected: each feature then says so, and nothing calls the API. The
 * SDK's own log is off, so it never writes a request body.
 */
export const ModelLive = Layer.unwrap(
  modelSettings.pipe(
    Effect.map(({ apiKey, baseUrl }) =>
      modelWith(
        Option.isSome(apiKey) && Redacted.value(apiKey.value).trim() !== ''
          ? new Anthropic({
              apiKey: Redacted.value(apiKey.value),
              baseURL: Option.getOrUndefined(baseUrl),
              timeout: attemptTimeout,
              logLevel: 'off',
            })
          : undefined,
      ),
    ),
  ),
);
