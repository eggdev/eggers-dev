import * as Model from '@repo/model/config/model';
import * as Completion from '@repo/model/runtime/openai-completion.server';
import type { Usage } from '@repo/model/runtime/openai-completion.server';
import { AiBinding } from '@repo/model/service/ai-binding';
import type { WorkersAi } from '@repo/model/service/ai-binding';
import * as ModelService from '@repo/model/service/model';
import type { ModelAnswer, ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import { ModelProvider } from '@repo/model/service/provider';
import type { Charge, Provider } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Layer, Option, Stream } from 'effect';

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
    messages: Completion.messagesOf({ ...request, turns: [], said: request.question }),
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
    const usage = Completion.usageIn(raw);
    yield* chargeOf(charge, usage);
    const [choice] = Completion.completionOf(raw)?.choices ?? [];
    const counts = yield* Completion.ended(
      ModelService.workersAiModel,
      { stop: choice?.finish_reason ?? null, usage },
      request.maxTokens,
    );
    const text = choice?.message?.content?.trim() ?? '';
    if (text === '') {
      return yield* failed('unreadable', 'The answer held no text.');
    }
    const json = yield* Completion.parse(text, 'The answer was not JSON.');
    return yield* Option.match(request.decode(json), {
      onNone: () => Effect.fail(failed('unreadable', 'The answer was not in the shape asked for.')),
      onSome: (output) => Effect.succeed({ output, usage: counts }),
    });
  }).pipe(Effect.tapError(Completion.logFailure(ModelService.workersAiModel)));
}

/** Whether Workers AI answered a stream, as it does with `stream: true`. */
const isStream = (value: unknown): value is ReadableStream<Uint8Array> =>
  value instanceof ReadableStream;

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
      messages: Completion.messagesOf(request),
      max_completion_tokens: request.maxTokens,
      reasoning_effort: reasoningEfforts[request.effort],
      stream: true,
    };
    const opened = Effect.tryPromise({
      try: () => ai.run(ModelService.workersAiModel, inputs, optionsOf(gateway, controller.signal)),
      catch: failureOf,
    }).pipe(
      Effect.filterOrFail(isStream, () =>
        failed('unreadable', 'Workers AI answered a talk with no stream.'),
      ),
    );
    return Completion.completionStream(
      ModelService.workersAiModel,
      request.maxTokens,
      controller,
      opened,
      failureOf,
      (usage) => chargeOf(charge, usage),
      'chunk-deltas',
    );
  });
}

const notConnected = failed('not-connected', 'The Worker has no AI binding.');

/** The provider with the binding, or the provider that is not connected. */
function workersAiProviderOf(ai: WorkersAi | null, gateway?: string): Provider {
  return ai === null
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
      };
}

/** Reads the Workers AI provider from `AiBinding` and `AI_GATEWAY_ID`. */
export const readWorkersAiProvider = Effect.gen(function* () {
  const ai = yield* AiBinding;
  const id = Option.getOrUndefined((yield* Model.workersAiSettings).gatewayId)?.trim();
  return workersAiProviderOf(ai, id === '' ? undefined : id);
});

/**
 * The Workers AI provider, from the `AI` binding and `AI_GATEWAY_ID`. With no
 * binding it is not connected, and nothing is called. A blank gateway ID
 * means no gateway.
 */
export const WorkersAiLive = Layer.effect(ModelProvider)(readWorkersAiProvider);
