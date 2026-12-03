import { workersAiSettings } from '@repo/model/config/model';
import { AiBinding } from '@repo/model/service/ai-binding';
import type { WorkersAi } from '@repo/model/service/ai-binding';
import { Model, workersAiModel } from '@repo/model/service/model';
import type { ModelAnswer, ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import { ModelSpend, recorderOf, workersAiCostOf } from '@repo/model/service/spend';
import type { RecordCost } from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Layer, Option, Schema, Stream } from 'effect';

/**
 * The default model: Cloudflare Workers AI through the Worker's `AI` binding,
 * with no key. The model answers in the shape of an OpenAI chat completion,
 * and thinks before it answers: its reasoning counts in its output tokens and
 * never reaches the caller. Workers AI caches a repeated prefix by itself,
 * with no breakpoint, so a request keeps only the order of the prompt. The
 * binding does not retry. Each call that answered records its cost, so the
 * monthly budget counts it. Nothing here logs a prompt, a reasoning or an
 * answer, since all hold the owner's career information. A log line holds
 * only counts and codes.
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
 * The `reasoning_effort` of each effort. The model takes `low`, `high` and
 * `max`, and reads `medium` as `high`.
 */
const reasoningEfforts = { low: 'low', medium: 'high', high: 'max' } as const;

const Usage = Schema.Struct({
  neurons: Schema.optional(Schema.NullOr(Schema.Number)),
  prompt_tokens: Schema.optional(Schema.Number),
  completion_tokens: Schema.optional(Schema.Number),
  prompt_tokens_details: Schema.optional(
    Schema.NullOr(Schema.Struct({ cached_tokens: Schema.optional(Schema.NullOr(Schema.Number)) })),
  ),
});
type Usage = typeof Usage.Type;

/** The text of a message or a delta. Its `reasoning` is left out, so it never reaches the caller. */
const Text = Schema.Struct({ content: Schema.optional(Schema.NullOr(Schema.String)) });

/**
 * One chat completion, or one chunk of its stream. An answer holds a
 * `message`, a chunk a `delta`. The stream closes with an event of Workers
 * AI that holds no `choices`, only the usage of the whole call.
 */
const Completion = Schema.Struct({
  choices: Schema.optional(
    Schema.Array(
      Schema.Struct({
        message: Schema.optional(Schema.NullOr(Text)),
        delta: Schema.optional(Schema.NullOr(Text)),
        finish_reason: Schema.optional(Schema.NullOr(Schema.String)),
      }),
    ),
  ),
  usage: Schema.optional(Schema.NullOr(Usage)),
});
const completionOf = (raw: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Completion)(raw));

/** The usage of a call, as counts only. The cached part of the prompt is apart from the rest. */
const usageOf = (usage: Usage | null | undefined) => {
  const prompt = usage?.prompt_tokens ?? 0;
  const cached = Math.min(usage?.prompt_tokens_details?.cached_tokens ?? 0, prompt);
  return {
    inputTokens: prompt - cached,
    outputTokens: usage?.completion_tokens ?? 0,
    cacheReadTokens: cached,
    cacheWriteTokens: 0,
  };
};

/** What a call cost: its neurons, or its tokens at the model's prices. */
const costOf = (usage: Usage | null | undefined) =>
  workersAiCostOf(usageOf(usage), usage?.neurons ?? 0);

/** How a call ended: the last finish reason the model named, and its usage. */
type End = { readonly stop: string | null; readonly usage: Usage | null | undefined };

/**
 * Logs the end of a call, and fails when the answer is not whole: the model
 * stopped at its token limit, as `length` or as many output tokens as it may
 * write, its thinking included, or a filter stopped it.
 */
const ended = ({ stop, usage }: End, maxTokens: number) => {
  const counts = usageOf(usage);
  const check = Effect.suspend(() => {
    if (stop === 'content_filter') {
      return Effect.fail(failed('refused', 'A content filter stopped the answer.'));
    }
    if (stop === 'length' || counts.outputTokens >= maxTokens) {
      return Effect.fail(
        failed('too-long', `The answer stopped at ${counts.outputTokens} tokens.`),
      );
    }
    return Effect.succeed(counts);
  });
  return Effect.logInfo('A model call ended', {
    model: workersAiModel,
    stopReason: stop ?? 'none',
    ...counts,
  }).pipe(Effect.andThen(check));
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
  record: RecordCost,
): Effect.Effect<ModelAnswer<A>, ModelFailed> {
  const inputs = {
    messages: messagesOf({ ...request, turns: [], said: request.question }),
    max_completion_tokens: request.maxTokens,
    reasoning_effort: reasoningEfforts[request.effort],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'answer',
        strict: true,
        schema: { ...request.schema },
      },
    },
  };
  return Effect.gen(function* () {
    const raw = yield* Effect.tryPromise({
      try: (signal) => ai.run(workersAiModel, inputs, optionsOf(gateway, signal)),
      catch: failureOf,
    });
    const answer = completionOf(raw);
    yield* record(costOf(answer?.usage));
    const [choice] = answer?.choices ?? [];
    const usage = yield* ended(
      { stop: choice?.finish_reason ?? null, usage: answer?.usage },
      request.maxTokens,
    );
    const text = choice?.message?.content?.trim() ?? '';
    if (text === '') {
      return yield* failed('unreadable', 'The answer held no text.');
    }
    const json = yield* parse(text, 'The answer was not JSON.');
    return yield* Option.match(request.decode(json), {
      onNone: () => Effect.fail(failed('unreadable', 'The answer was not in the shape asked for.')),
      onSome: (output) => Effect.succeed({ output, usage }),
    });
  }).pipe(Effect.tapError(logFailure));
}

/** Whether Workers AI answered a stream, as it does with `stream: true`. */
const isStream = (value: unknown): value is ReadableStream<Uint8Array> =>
  value instanceof ReadableStream;

/** Adds the counts of one chunk's usage to the counts so far. */
const plus = (sum: Usage | undefined, usage: Usage | null | undefined): Usage | undefined =>
  usage
    ? {
        prompt_tokens: (sum?.prompt_tokens ?? 0) + (usage.prompt_tokens ?? 0),
        completion_tokens: (sum?.completion_tokens ?? 0) + (usage.completion_tokens ?? 0),
        neurons: (sum?.neurons ?? 0) + (usage.neurons ?? 0),
        prompt_tokens_details: {
          cached_tokens:
            (sum?.prompt_tokens_details?.cached_tokens ?? 0) +
            (usage.prompt_tokens_details?.cached_tokens ?? 0),
        },
      }
    : sum;

/**
 * The text of one talk, piece by piece, from the Server-Sent Events of
 * `stream: true`, up to `[DONE]`. Only the `content` of each delta streams:
 * the reasoning that comes first stays out. Each chunk counts its own tokens,
 * and the closing event of Workers AI counts the whole call; that count wins
 * when it comes. A stop at the token limit fails the stream after its text,
 * so the caller never takes a cut reply as whole. Ending the stream early
 * cancels the body and aborts the request. The cost of what came records
 * once the stream ends, early too.
 */
export function chatWith(
  ai: WorkersAi,
  gateway: string | undefined,
  request: ModelChatRequest,
  record: RecordCost,
): Stream.Stream<string, ModelFailed> {
  return Stream.suspend(() => {
    const controller = new AbortController();
    const inputs = {
      messages: messagesOf(request),
      max_completion_tokens: request.maxTokens,
      reasoning_effort: reasoningEfforts[request.effort],
      stream: true,
    };
    let stop: string | null = null;
    let summed: Usage | undefined;
    let total: Usage | undefined;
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
        const chunk = completionOf(raw);
        if (chunk?.choices === undefined) {
          total = chunk?.usage ?? total;
          return '';
        }
        summed = plus(summed, chunk.usage);
        const [choice] = chunk.choices;
        stop = choice?.finish_reason ?? stop;
        return choice?.delta?.content ?? '';
      }),
      Stream.filter((piece) => piece !== ''),
      Stream.onEnd(
        Effect.suspend(() => ended({ stop, usage: total ?? summed }, request.maxTokens)),
      ),
      Stream.tapError(logFailure),
      Stream.ensuring(
        Effect.suspend(() => {
          controller.abort();
          return record(costOf(total ?? summed));
        }),
      ),
    );
  });
}

const notConnected = failed('not-connected', 'The Worker has no AI binding.');

/** The model with the binding, or the model that is not connected. */
function workersAiModelWith(ai: WorkersAi | null, record: RecordCost, gateway?: string) {
  return Layer.succeed(Model)(
    ai === null
      ? {
          connected: false,
          ask: () => Effect.fail(notConnected),
          chat: () => Stream.fail(notConnected),
        }
      : {
          connected: true,
          ask: (request) => askWith(ai, gateway, request, record),
          chat: (request) => chatWith(ai, gateway, request, record),
        },
  );
}

/**
 * The Workers AI model, from the `AI` binding and `AI_GATEWAY_ID`. With no
 * binding it is not connected, and nothing is called. A blank gateway ID
 * means no gateway. Each call records its cost in `ModelSpend`.
 */
export const WorkersAiLive = Layer.unwrap(
  Effect.gen(function* () {
    const ai = yield* AiBinding;
    const id = Option.getOrUndefined((yield* workersAiSettings).gatewayId)?.trim();
    const record = recorderOf(yield* ModelSpend);
    return workersAiModelWith(ai, record, id === '' ? undefined : id);
  }),
);
