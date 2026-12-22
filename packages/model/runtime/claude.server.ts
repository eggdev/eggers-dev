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
import * as Model from '@repo/model/config/model';
import * as ModelService from '@repo/model/service/model';
import type {
  ModelAnswer,
  ModelChatRequest,
  ModelRequest,
  ModelUsage,
} from '@repo/model/service/model';
import { ModelProvider } from '@repo/model/service/provider';
import type { Charge } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Effect, Layer, Option, Redacted, Stream } from 'effect';

/**
 * The Claude model: the Claude API through the official SDK. The SDK makes
 * no retry of its own, since each attempt bills and the monthly budget holds
 * one attempt's worst case. Nothing here logs a prompt or an answer: both hold the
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
    return failed(
      'rejected',
      `${status(error)} The model ${ModelService.claudeModel} is not available.`,
    );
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

/**
 * Charges the cost of a message when its usage is whole; a usage with a
 * missing or broken count charges nothing, so the call stays at its hold.
 */
const chargeOf = (charge: Charge, message: Anthropic.Message) => {
  const usd = Spend.claudeCostOf(message.usage);
  return usd === undefined ? Effect.void : charge(usd);
};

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
 * The failure of a stop reason, or none when the model ended its turn. A
 * refusal and an answer cut off at its token limit are failures with a plain
 * reason.
 */
export function stopProblem(message: Anthropic.Message): ModelFailed | undefined {
  const stop = message.stop_reason;
  if (stop === 'refusal') {
    const category = message.stop_details?.category ?? 'none';
    return failed('refused', `The model declined. Category: ${category}.`);
  }
  if (stop === 'max_tokens' || stop === 'model_context_window_exceeded') {
    return failed('too-long', `The answer stopped at ${stop}.`);
  }
  if (stop !== 'end_turn' && stop !== 'stop_sequence') {
    return failed('unreadable', `The answer stopped at ${stop ?? 'no reason'}.`);
  }
  return undefined;
}

/**
 * Reads a message: the stop reason first, then the one text block, as JSON in
 * the shape of the request. A thinking block may come first, so the answer is
 * found by its type, not by its place.
 */
export function readMessage<A>(
  message: Anthropic.Message,
  decode: ModelRequest<A>['decode'],
): Effect.Effect<ModelAnswer<A>, ModelFailed> {
  const stopped = stopProblem(message);
  if (stopped) {
    return Effect.fail(stopped);
  }
  const text = message.content.find((block) => block.type === 'text')?.text;
  if (text === undefined || text.trim() === '') {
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
    model: ModelService.claudeModel,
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
          {
            type: 'text',
            text: request.context,
            cache_control: { type: 'ephemeral' },
          },
          { type: 'text', text: request.question },
        ],
      },
    ],
  };
}

/**
 * The body of one talk. The prefix is the one of `bodyOf`: the instructions,
 * then the context with a breakpoint, so a talk and a structured request of
 * the same feature share a cached prefix. Each earlier turn follows as a user
 * message and an assistant message, then the newest message. No output
 * format: the reply is plain text.
 */
export function chatBodyOf(request: ModelChatRequest): Anthropic.MessageStreamParams {
  const [first, ...rest] = request.turns;
  const opening = first?.said ?? request.said;
  const later: Anthropic.MessageParam[] = first
    ? [
        { role: 'assistant', content: first.answer },
        ...rest.flatMap((turn): Anthropic.MessageParam[] => [
          { role: 'user', content: turn.said },
          { role: 'assistant', content: turn.answer },
        ]),
        { role: 'user', content: request.said },
      ]
    : [];
  return {
    model: ModelService.claudeModel,
    max_tokens: request.maxTokens,
    output_config: { effort: request.effort },
    system: request.instructions,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: request.context,
            cache_control: { type: 'ephemeral' },
          },
          { type: 'text', text: opening },
        ],
      },
      ...later,
    ],
  };
}

/** The events of one streamed message, and the whole message once it ends. */
type MessageEvents = AsyncIterable<Anthropic.MessageStreamEvent> & {
  readonly finalMessage: () => Promise<Anthropic.Message>;
};

/** Starts one streamed message. The live model starts it with the SDK client. */
export type StartStream = (
  body: Anthropic.MessageStreamParams,
  signal: AbortSignal,
) => MessageEvents;

/** The text of a stream event, or '' for each event that is not a piece of text. */
const textOf = (event: Anthropic.MessageStreamEvent) =>
  event.type === 'content_block_delta' && event.delta.type === 'text_delta' ? event.delta.text : '';

/**
 * The text of one talk, piece by piece, as the API streams it. Only text
 * pieces pass: a thinking block streams first and stays out. After the last
 * piece, the stop reason of the whole message decides: a refusal or a stop
 * at the limit fails the stream, so the caller never takes a cut reply as
 * whole, and so does a message with no text but blanks. Ending the stream
 * early aborts the request. A talk charges the
 * usage of its whole message; one that broke or was ended early charges
 * nothing and stays at its hold, and the usage that its events counted so
 * far is logged.
 */
export function chatWith(
  start: StartStream,
  request: ModelChatRequest,
  charge: Charge,
): Stream.Stream<string, ModelFailed> {
  return Stream.suspend(() => {
    const controller = new AbortController();
    const events = start(chatBodyOf(request), controller.signal);
    const partial = { inputTokens: 0, outputTokens: 0 };
    let text = false;
    const end = Effect.tryPromise({
      try: () => events.finalMessage(),
      catch: failureOf,
    }).pipe(
      Effect.tap((message) =>
        Effect.logInfo('A model call ended', {
          model: ModelService.claudeModel,
          stopReason: message.stop_reason,
          ...usageOf(message),
        }),
      ),
      Effect.tap((message) => chargeOf(charge, message)),
      Effect.flatMap((message) => {
        const stopped = stopProblem(message);
        if (stopped) {
          return Effect.fail(stopped);
        }
        return text ? Effect.void : Effect.fail(failed('unreadable', 'The answer held no text.'));
      }),
    );
    return Stream.fromAsyncIterable(events, failureOf).pipe(
      Stream.tap((event) =>
        Effect.sync(() => {
          if (event.type === 'message_start') {
            partial.inputTokens = event.message.usage.input_tokens;
          } else if (event.type === 'message_delta') {
            partial.outputTokens = event.usage.output_tokens;
          }
        }),
      ),
      Stream.map(textOf),
      Stream.filter((piece) => piece !== ''),
      Stream.tap((piece) =>
        Effect.sync(() => {
          text ||= piece.trim() !== '';
        }),
      ),
      Stream.onEnd(end),
      Stream.tapError(({ problem, detail }) =>
        Effect.logWarning('A model call failed', {
          model: ModelService.claudeModel,
          problem,
          detail,
        }),
      ),
      Stream.ensuring(
        Effect.suspend(() => {
          controller.abort();
          return Effect.logDebug('A model talk closed', {
            model: ModelService.claudeModel,
            ...partial,
          });
        }),
      ),
    );
  });
}

/** Sends one structured request. The live model sends it with the SDK client. */
export type CreateMessage = (
  body: Anthropic.MessageCreateParamsNonStreaming,
  signal: AbortSignal,
) => Promise<Anthropic.Message>;

/**
 * One structured request. The answer charges its cost before it is read, so
 * an answer that fails the check still counts against the budget.
 */
export function askWith<A>(
  create: CreateMessage,
  request: ModelRequest<A>,
  charge: Charge,
): Effect.Effect<ModelAnswer<A>, ModelFailed> {
  return Effect.tryPromise({
    try: (signal) => create(bodyOf(request), signal),
    catch: failureOf,
  }).pipe(
    Effect.tap((message) =>
      Effect.logInfo('A model call ended', {
        model: ModelService.claudeModel,
        stopReason: message.stop_reason,
        ...usageOf(message),
      }),
    ),
    Effect.tap((message) => chargeOf(charge, message)),
    Effect.flatMap((message) => readMessage(message, request.decode)),
    Effect.tapError(({ problem, detail }) =>
      Effect.logWarning('A model call failed', {
        model: ModelService.claudeModel,
        problem,
        detail,
      }),
    ),
  );
}

/** The provider with a client, or the provider that is not connected. */
function providerWith(client: Anthropic | undefined) {
  return Layer.succeed(ModelProvider)({
    connected: client !== undefined,
    hold: Spend.claudeHold,
    ask: (request, charge) =>
      client === undefined
        ? Effect.fail(failed('not-connected', 'ANTHROPIC_API_KEY is not set.'))
        : askWith((body, signal) => client.messages.create(body, { signal }), request, charge),
    chat: (request, charge) =>
      client === undefined
        ? Stream.fail(failed('not-connected', 'ANTHROPIC_API_KEY is not set.'))
        : chatWith((body, signal) => client.messages.stream(body, { signal }), request, charge),
  });
}

/** The client's options: one attempt per call, a timeout, and no log of the SDK's own. */
export const clientOptions = { timeout: attemptTimeout, maxRetries: 0, logLevel: 'off' } as const;

/**
 * The live provider, from the environment. With no `ANTHROPIC_API_KEY` it
 * is not connected: each feature then says so, and nothing calls the API.
 * The SDK's own log is off, so it never writes a request body.
 */
export const ClaudeLive = Layer.unwrap(
  Effect.gen(function* () {
    const { apiKey, baseUrl } = yield* Model.modelSettings;
    return providerWith(
      Option.isSome(apiKey) && Redacted.value(apiKey.value).trim() !== ''
        ? new Anthropic({
            apiKey: Redacted.value(apiKey.value),
            baseURL: Option.getOrUndefined(baseUrl),
            ...clientOptions,
          })
        : undefined,
    );
  }),
);
