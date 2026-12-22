import * as Model from '@repo/model/config/model';
import { AiBinding } from '@repo/model/service/ai-binding';
import type { WorkersAi } from '@repo/model/service/ai-binding';
import * as ModelService from '@repo/model/service/model';
import type { ModelAnswer, ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import { ModelProvider } from '@repo/model/service/provider';
import type { Charge } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Layer, Option, Schema, Stream } from 'effect';

/**
 * The default model: Cloudflare Workers AI through the Worker's `AI` binding,
 * with no key. The model answers in the shape of an OpenAI chat completion,
 * and thinks before it answers: its reasoning counts in its output tokens and
 * never reaches the caller. Workers AI caches a repeated prefix by itself,
 * with no breakpoint, so a request keeps only the order of the prompt. The
 * binding does not retry. A call charges its cost to the monthly budget only
 * when its usage is whole and readable: an answer's usage, or a stream that
 * the model finished. Any other call stays at its hold. Nothing here logs a prompt, a reasoning or an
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
 * The text of one chat completion, or one chunk of its stream. An answer
 * holds a `message`, a chunk a `delta`. The stream closes with an event of
 * Workers AI that holds no `choices`, only the usage of the whole call. The
 * usage decodes apart, so a malformed answer keeps its usage.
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
});
const completionOf = (raw: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Completion)(raw));

const Usages = Schema.Struct({ usage: Schema.optional(Schema.NullOr(Usage)) });

/** The usage of an answer or an event, read apart from its text, or undefined when it has none. */
const usageIn = (raw: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Usages)(raw))?.usage ?? undefined;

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

/**
 * What a call cost, when its usage is whole and valid: its neurons, or its
 * tokens at the model's prices. Otherwise undefined, and the hold stays.
 */
const costOf = (usage: Usage | undefined) =>
  usage === undefined
    ? undefined
    : Spend.workersAiCostOf({
        neurons: usage.neurons,
        prompt: usage.prompt_tokens,
        completion: usage.completion_tokens,
        cached: usage.prompt_tokens_details?.cached_tokens,
      });

/** Charges the cost of a whole usage; a usage that is not whole charges nothing. */
const chargeOf = (charge: Charge, usage: Usage | undefined) => {
  const usd = costOf(usage);
  return usd === undefined ? Effect.void : charge(usd);
};

/** How a call ended: the last finish reason the model named, and its usage. */
type End = { readonly stop: string | null; readonly usage: Usage | undefined };

/**
 * Logs the end of a call, and fails when the answer is not whole. Only
 * `stop`, the model's own end of its turn, is whole. A filter is `refused`.
 * A stop at the token limit, as `length` or as many output tokens as it may
 * write, its thinking included, is `too-long`. No finish reason at all is
 * `no-answer`, and any other reason `unreadable`.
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
    if (stop === null) {
      return Effect.fail(failed('no-answer', 'The answer ended with no finish reason.'));
    }
    if (stop !== 'stop') {
      return Effect.fail(failed('unreadable', `The answer stopped at ${stop}.`));
    }
    return Effect.succeed(counts);
  });
  return Effect.logInfo('A model call ended', {
    model: ModelService.workersAiModel,
    stopReason: stop ?? 'none',
    ...counts,
  }).pipe(Effect.andThen(check));
};

const logFailure = ({ problem, detail }: ModelFailed) =>
  Effect.logWarning('A model call failed', { model: ModelService.workersAiModel, problem, detail });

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
  charge: Charge,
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
      try: (signal) => ai.run(ModelService.workersAiModel, inputs, optionsOf(gateway, signal)),
      catch: failureOf,
    });
    const usage = usageIn(raw);
    yield* chargeOf(charge, usage);
    const [choice] = completionOf(raw)?.choices ?? [];
    const counts = yield* ended({ stop: choice?.finish_reason ?? null, usage }, request.maxTokens);
    const text = choice?.message?.content?.trim() ?? '';
    if (text === '') {
      return yield* failed('unreadable', 'The answer held no text.');
    }
    const json = yield* parse(text, 'The answer was not JSON.');
    return yield* Option.match(request.decode(json), {
      onNone: () => Effect.fail(failed('unreadable', 'The answer was not in the shape asked for.')),
      onSome: (output) => Effect.succeed({ output, usage: counts }),
    });
  }).pipe(Effect.tapError(logFailure));
}

/** Whether Workers AI answered a stream, as it does with `stream: true`. */
const isStream = (value: unknown): value is ReadableStream<Uint8Array> =>
  value instanceof ReadableStream;

/** Adds the counts of one chunk's usage to the counts so far. */
const plus = (sum: Usage | undefined, usage: Usage | undefined): Usage | undefined =>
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
 * when it comes. The stream must end with the model's own `stop` and some
 * text; any other end fails it after its text, so the caller never takes a
 * cut reply as whole. Ending the stream early cancels the body and aborts
 * the request. A stream that the model finished charges the usage of its
 * closing event, the whole call's; one with no valid closing usage, or that
 * broke, was cancelled or ended with no finish reason, charges nothing and
 * stays at its hold, and the usage that its chunks counted is logged.
 */
export function chatWith(
  ai: WorkersAi,
  gateway: string | undefined,
  request: ModelChatRequest,
  charge: Charge,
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
    let text = false;
    const opened = Effect.tryPromise({
      try: () => ai.run(ModelService.workersAiModel, inputs, optionsOf(gateway, controller.signal)),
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
        const usage = usageIn(raw);
        const chunk = completionOf(raw);
        if (chunk?.choices === undefined) {
          total = usage ?? total;
          return '';
        }
        summed = plus(summed, usage);
        const [choice] = chunk.choices;
        stop = choice?.finish_reason ?? stop;
        const piece = choice?.delta?.content ?? '';
        text ||= piece.trim() !== '';
        return piece;
      }),
      Stream.filter((piece) => piece !== ''),
      Stream.onEnd(
        Effect.suspend(() =>
          Effect.andThen(
            stop === null ? Effect.void : chargeOf(charge, total),
            ended({ stop, usage: total ?? summed }, request.maxTokens),
          ),
        ).pipe(
          Effect.andThen(
            Effect.suspend(() =>
              text ? Effect.void : Effect.fail(failed('unreadable', 'The answer held no text.')),
            ),
          ),
        ),
      ),
      Stream.tapError(logFailure),
      Stream.ensuring(
        Effect.suspend(() => {
          controller.abort();
          return Effect.logDebug('A model talk closed', {
            model: ModelService.workersAiModel,
            ...usageOf(total ?? summed),
          });
        }),
      ),
    );
  });
}

const notConnected = failed('not-connected', 'The Worker has no AI binding.');

/** The provider with the binding, or the provider that is not connected. */
function workersAiProviderWith(ai: WorkersAi | null, gateway?: string) {
  return Layer.succeed(ModelProvider)(
    ai === null
      ? {
          connected: false,
          hold: Spend.workersAiHold,
          ask: () => Effect.fail(notConnected),
          chat: () => Stream.fail(notConnected),
        }
      : {
          connected: true,
          hold: Spend.workersAiHold,
          ask: (request, charge) => askWith(ai, gateway, request, charge),
          chat: (request, charge) => chatWith(ai, gateway, request, charge),
        },
  );
}

/**
 * The Workers AI provider, from the `AI` binding and `AI_GATEWAY_ID`. With no
 * binding it is not connected, and nothing is called. A blank gateway ID
 * means no gateway.
 */
export const WorkersAiLive = Layer.unwrap(
  Effect.gen(function* () {
    const ai = yield* AiBinding;
    const id = Option.getOrUndefined((yield* Model.workersAiSettings).gatewayId)?.trim();
    return workersAiProviderWith(ai, id === '' ? undefined : id);
  }),
);
