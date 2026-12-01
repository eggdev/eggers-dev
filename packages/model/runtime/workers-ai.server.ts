import { workersAiSettings } from '@repo/model/config/model';
import { AiBinding } from '@repo/model/service/ai-binding';
import type { WorkersAi } from '@repo/model/service/ai-binding';
import { Model, workersAiModel } from '@repo/model/service/model';
import type { ModelAnswer, ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Layer, Option, Schema, Stream } from 'effect';

/**
 * The default model: Cloudflare Workers AI through the Worker's `AI` binding,
 * with no key. Workers AI has no cache breakpoint and no thinking setting, so
 * a request keeps only the order of the prompt. The binding does not retry.
 * Nothing here logs a prompt or an answer, since both hold the owner's career
 * information. A log line holds only counts and codes.
 */

const failed = (problem: ModelProblem, detail: string) => new ModelFailed({ problem, detail });

/**
 * The problem of each Workers AI error code: the daily neurons and the
 * capacity are used up, the request is too large, the account may not use the
 * model, and the request or the model is wrong.
 */
const codeProblems: ReadonlyArray<readonly [ModelProblem, ReadonlyArray<string>]> = [
  ['busy', ['3036', '3040']],
  ['too-long', ['3006']],
  ['key-refused', ['3023', '3041', '5016', '5018', '5035']],
  ['rejected', ['3003', '3039', '3042', '5004', '5005', '5007', '5019', '5028']],
];

/**
 * The failure of an error of the binding. Workers AI starts its message with
 * a code, such as `3036: ...`, and AI Gateway with `AiGatewayError: <code>:`.
 * The detail holds the code only: a message can quote the request.
 */
export function failureOf(error: unknown): ModelFailed {
  if (error instanceof ModelFailed) {
    return error;
  }
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  if (/JSON Mode couldn't be met/iu.test(message)) {
    return failed('unreadable', 'Workers AI could not hold the answer to the schema.');
  }
  const code = /(?:^|\W)(\d{4}):/u.exec(message)?.[1] ?? '';
  const problem = codeProblems.find(([, codes]) => codes.includes(code))?.[0];
  if (problem) {
    return failed(problem, `Workers AI answered with code ${code}.`);
  }
  if (/rate.?limit|too many requests|\b429\b/iu.test(message)) {
    return failed('busy', 'Workers AI or its gateway is rate limited.');
  }
  return failed('no-answer', code ? `Workers AI answered with code ${code}.` : 'No answer came.');
}

/**
 * The text of one stream event. Workers AI sends a token that reads as a
 * number, such as `3`, as a JSON number, so a number is text too.
 */
function pieceOf(response: unknown): string {
  if (typeof response === 'string') {
    return response;
  }
  return typeof response === 'number' && Number.isFinite(response) ? String(response) : '';
}

/** One answer of Workers AI, or one event of its stream. JSON mode may give `response` parsed. */
const Answer = Schema.Struct({
  response: Schema.optional(Schema.Unknown),
  finish_reason: Schema.optional(Schema.NullOr(Schema.String)),
  usage: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        prompt_tokens: Schema.optional(Schema.Number),
        completion_tokens: Schema.optional(Schema.Number),
      }),
    ),
  ),
});
type Answer = typeof Answer.Type;
const answerOf = (raw: unknown) => Option.getOrUndefined(Schema.decodeUnknownOption(Answer)(raw));

/** The usage of an answer, as counts only. Workers AI reports no cache. */
const usageOf = (answer?: Answer) => ({
  inputTokens: answer?.usage?.prompt_tokens ?? 0,
  outputTokens: answer?.usage?.completion_tokens ?? 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
});

/**
 * Logs the end of a call, and fails when the answer stopped at its token
 * limit: the model says `length`, or wrote as many tokens as it may. Workers
 * AI often names no reason, so the count decides then.
 */
const ended = (answer: Answer | undefined, maxTokens: number) => {
  const usage = usageOf(answer);
  const stop = answer?.finish_reason ?? 'none';
  return Effect.logInfo('A model call ended', {
    model: workersAiModel,
    stopReason: stop,
    ...usage,
  }).pipe(
    Effect.andThen(
      stop === 'length' || usage.outputTokens >= maxTokens
        ? Effect.fail(failed('too-long', `The answer stopped at ${usage.outputTokens} tokens.`))
        : Effect.succeed(usage),
    ),
  );
};

const logFailure = ({ problem, detail }: ModelFailed) =>
  Effect.logWarning('A model call failed', { model: workersAiModel, problem, detail });

/** JSON text, parsed. The error of JSON.parse can quote the text, so it is not kept. */
const parse = (text: string, detail: string) =>
  Effect.try({ try: (): unknown => JSON.parse(text), catch: () => failed('unreadable', detail) });

/**
 * The messages of a prompt: the instructions as the system message, then the
 * context and the first message in one user message, then each later turn.
 */
function messagesOf(request: ModelChatRequest) {
  const [first, ...rest] = request.turns;
  const later = first
    ? [first.answer, ...rest.flatMap((turn) => [turn.said, turn.answer]), request.said]
    : [];
  return [
    { role: 'system', content: request.instructions },
    { role: 'user', content: `${request.context}\n\n${first?.said ?? request.said}` },
    ...later.map((content, index) => ({ role: index % 2 === 0 ? 'assistant' : 'user', content })),
  ];
}

/** The options of one call: the gateway when one is set, and the signal that cancels it. */
const optionsOf = (gateway: string | undefined, signal: AbortSignal) =>
  gateway === undefined ? { signal } : { signal, gateway: { id: gateway } };

/**
 * One structured request, in JSON mode with the schema of the answer. The
 * stop decides first, then the text as JSON in the shape of the request. A
 * failure never quotes the answer.
 */
export function askWith<A>(
  ai: WorkersAi,
  gateway: string | undefined,
  request: ModelRequest<A>,
): Effect.Effect<ModelAnswer<A>, ModelFailed> {
  const inputs = {
    messages: messagesOf({ ...request, turns: [], said: request.question }),
    max_tokens: request.maxTokens,
    response_format: { type: 'json_schema', json_schema: { ...request.schema } },
  };
  return Effect.gen(function* () {
    const raw = yield* Effect.tryPromise({
      try: (signal) => ai.run(workersAiModel, inputs, optionsOf(gateway, signal)),
      catch: failureOf,
    });
    const answer = answerOf(raw);
    const usage = yield* ended(answer, request.maxTokens);
    const response = answer?.response;
    if (response === undefined || response === null) {
      return yield* failed('unreadable', 'The answer held no text.');
    }
    const json =
      typeof response === 'string' ? yield* parse(response, 'The answer was not JSON.') : response;
    return yield* Option.match(request.decode(json), {
      onNone: () => Effect.fail(failed('unreadable', 'The answer was not in the shape asked for.')),
      onSome: (output) => Effect.succeed({ output, usage }),
    });
  }).pipe(Effect.tapError(logFailure));
}

/** Whether Workers AI answered a stream, as it does with `stream: true`. */
const isStream = (value: unknown): value is ReadableStream<Uint8Array> =>
  value instanceof ReadableStream;

/**
 * The text of one talk, piece by piece, from the Server-Sent Events of
 * `stream: true`, up to `[DONE]`. A stop at the token limit fails the stream
 * after its text, so the caller never takes a cut reply as whole. Ending the
 * stream early cancels the body and aborts the request.
 */
export function chatWith(
  ai: WorkersAi,
  gateway: string | undefined,
  request: ModelChatRequest,
): Stream.Stream<string, ModelFailed> {
  return Stream.suspend(() => {
    const controller = new AbortController();
    const inputs = { messages: messagesOf(request), max_tokens: request.maxTokens, stream: true };
    let last: Answer | undefined;
    const opened = Effect.tryPromise({
      try: () => ai.run(workersAiModel, inputs, optionsOf(gateway, controller.signal)),
      catch: failureOf,
    }).pipe(
      Effect.filterOrFail(isStream, () =>
        failed('unreadable', 'Workers AI answered a talk with no stream.'),
      ),
    );
    // The stream of the body cancels its reader when it ends, early too.
    return Stream.fromEffect(opened).pipe(
      Stream.flatMap((body) =>
        Stream.fromReadableStream({ evaluate: () => body, onError: failureOf }),
      ),
      Stream.decodeText,
      Stream.splitLines,
      Stream.map((line) => /^data:\s?(.*)$/u.exec(line.trim())?.[1] ?? ''),
      Stream.takeWhile((data) => data !== '[DONE]'),
      Stream.filter((data) => data !== ''),
      Stream.mapEffect((data) => parse(data, 'An event of the stream was not JSON.')),
      Stream.map((raw) => {
        const answer = answerOf(raw);
        last = { ...last, ...answer, usage: answer?.usage ?? last?.usage };
        return pieceOf(answer?.response);
      }),
      Stream.filter((piece) => piece !== ''),
      Stream.onEnd(Effect.suspend(() => ended(last, request.maxTokens))),
      Stream.tapError(logFailure),
      Stream.ensuring(Effect.sync(() => controller.abort())),
    );
  });
}

const notConnected = failed('not-connected', 'The Worker has no AI binding.');

/** The model with the binding, or the model that is not connected. */
function workersAiModelWith(ai: WorkersAi | null, gateway?: string) {
  return Layer.succeed(Model)(
    ai === null
      ? {
          connected: false,
          ask: () => Effect.fail(notConnected),
          chat: () => Stream.fail(notConnected),
        }
      : {
          connected: true,
          ask: (request) => askWith(ai, gateway, request),
          chat: (request) => chatWith(ai, gateway, request),
        },
  );
}

/**
 * The Workers AI model, from the `AI` binding and `AI_GATEWAY_ID`. With no
 * binding it is not connected, and nothing is called. A blank gateway ID
 * means no gateway.
 */
export const WorkersAiLive = Layer.unwrap(
  Effect.gen(function* () {
    const ai = yield* AiBinding;
    const id = Option.getOrUndefined((yield* workersAiSettings).gatewayId)?.trim();
    return workersAiModelWith(ai, id === '' ? undefined : id);
  }),
);
