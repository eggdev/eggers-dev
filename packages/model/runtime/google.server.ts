import * as ModelConfig from '@repo/model/config/model';
import * as ModelService from '@repo/model/service/model';
import type { ModelAnswer, ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import { ModelProvider } from '@repo/model/service/provider';
import type { Charge, Provider } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Layer, Option, Redacted, Schema, Stream } from 'effect';

/**
 * Google Gemini through its OpenAI-compatible REST endpoint, with zero extra
 * SDK dependencies. Used either directly (`MODEL_PROVIDER=google`) or as an
 * automatic fallback when `GEMINI_API_KEY` or `GOOGLE_API_KEY` is configured.
 * Nothing here logs a prompt, a reasoning or an answer.
 */

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const attemptTimeoutMs = 90_000;

const failed = (problem: ModelProblem, detail: string) => new ModelFailed({ problem, detail });

const Usage = Schema.Struct({
  prompt_tokens: Schema.optional(Schema.Number),
  completion_tokens: Schema.optional(Schema.Number),
  prompt_tokens_details: Schema.optional(
    Schema.NullOr(Schema.Struct({ cached_tokens: Schema.optional(Schema.NullOr(Schema.Number)) })),
  ),
});
type Usage = typeof Usage.Type;

const Text = Schema.Struct({ content: Schema.optional(Schema.NullOr(Schema.String)) });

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

const Usages = Schema.Struct({ usage: Schema.optional(Schema.NullOr(Usage)) });

const completionOf = (raw: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Completion)(raw));

const usageIn = (raw: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Usages)(raw))?.usage ?? undefined;

const usageOf = (usage: Usage | undefined) => {
  const prompt = usage?.prompt_tokens ?? 0;
  const cached = Math.min(usage?.prompt_tokens_details?.cached_tokens ?? 0, prompt);
  return {
    inputTokens: prompt - cached,
    outputTokens: usage?.completion_tokens ?? 0,
    cacheReadTokens: cached,
    cacheWriteTokens: 0,
  };
};

const costOf = (usage: Usage | undefined) => {
  if (usage?.prompt_tokens === undefined || usage.completion_tokens === undefined) {
    return;
  }
  const cached = usage.prompt_tokens_details?.cached_tokens;
  return Spend.googleCostOf({
    prompt: usage.prompt_tokens,
    completion: usage.completion_tokens,
    ...(cached === undefined ? {} : { cached }),
  });
};

const chargeOf = (charge: Charge, usage: Usage | undefined) => {
  const usd = costOf(usage);
  return usd === undefined ? Effect.void : charge(usd);
};

export function failureOfStatus(status: number): ModelFailed {
  if (status === 401 || status === 403 || status === 402) {
    return failed('key-refused', `Google Gemini answered with status ${status}.`);
  }
  if (status === 429 || status === 529) {
    return failed('busy', `Google Gemini answered with status ${status}.`);
  }
  if (status === 413) {
    return failed('too-long', `Google Gemini answered with status ${status}.`);
  }
  if (status === 400 || status === 404) {
    return failed('rejected', `Google Gemini answered with status ${status}.`);
  }
  return failed('no-answer', `Google Gemini answered with status ${status}.`);
}

function failureOfError(error: unknown): ModelFailed {
  if (error instanceof ModelFailed) {
    return error;
  }
  return failed('no-answer', 'The call to Google Gemini failed before an answer.');
}

type End = { readonly stop: string | null; readonly usage: Usage | undefined };

const ended = (model: string, { stop, usage }: End, maxTokens: number) => {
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
    model,
    stopReason: stop ?? 'none',
    ...counts,
  }).pipe(Effect.andThen(check));
};

const logFailure =
  (model: string) =>
  ({ problem, detail }: ModelFailed) =>
    Effect.logWarning('A model call failed', { model, problem, detail });

const parse = (text: string, detail: string) =>
  Effect.try({ try: (): unknown => JSON.parse(text), catch: () => failed('unreadable', detail) });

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

export type GoogleOptions = {
  readonly apiKey: string;
  readonly model: string;
  readonly fetch?: typeof globalThis.fetch;
};

export function askWith<A>(
  options: GoogleOptions,
  request: ModelRequest<A>,
  charge: Charge,
): Effect.Effect<ModelAnswer<A>, ModelFailed> {
  const callFetch = options.fetch ?? globalThis.fetch;
  const body = JSON.stringify({
    model: options.model,
    messages: messagesOf({ ...request, turns: [], said: request.question }),
    max_tokens: request.maxTokens,
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'answer', strict: true, schema: { ...request.schema } },
    },
  });
  return Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      try: (signal) =>
        callFetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${options.apiKey}`,
          },
          body,
          signal: AbortSignal.any([signal, AbortSignal.timeout(attemptTimeoutMs)]),
        }),
      catch: failureOfError,
    });
    if (!response.ok) {
      return yield* failureOfStatus(response.status);
    }
    const rawText = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: failureOfError,
    });
    const raw = yield* parse(rawText, 'The answer was not JSON.');
    const usage = usageIn(raw);
    yield* chargeOf(charge, usage);
    const [choice] = completionOf(raw)?.choices ?? [];
    const counts = yield* ended(
      options.model,
      { stop: choice?.finish_reason ?? null, usage },
      request.maxTokens,
    );
    const text = choice?.message?.content?.trim() ?? '';
    if (text === '') {
      return yield* failed('unreadable', 'The answer held no text.');
    }
    const json = yield* parse(text, 'The answer content was not JSON.');
    return yield* Option.match(request.decode(json), {
      onNone: () => Effect.fail(failed('unreadable', 'The answer was not in the shape asked for.')),
      onSome: (output) => Effect.succeed({ output, usage: counts }),
    });
  }).pipe(Effect.tapError(logFailure(options.model)));
}

const plus = (sum: Usage | undefined, usage: Usage | undefined): Usage | undefined =>
  usage
    ? {
        prompt_tokens: (sum?.prompt_tokens ?? 0) + (usage.prompt_tokens ?? 0),
        completion_tokens: (sum?.completion_tokens ?? 0) + (usage.completion_tokens ?? 0),
        prompt_tokens_details: {
          cached_tokens:
            (sum?.prompt_tokens_details?.cached_tokens ?? 0) +
            (usage.prompt_tokens_details?.cached_tokens ?? 0),
        },
      }
    : sum;

export function chatWith(
  options: GoogleOptions,
  request: ModelChatRequest,
  charge: Charge,
): Stream.Stream<string, ModelFailed> {
  const callFetch = options.fetch ?? globalThis.fetch;
  return Stream.suspend(() => {
    const controller = new AbortController();
    const payload = JSON.stringify({
      model: options.model,
      messages: messagesOf(request),
      max_tokens: request.maxTokens,
      stream: true,
      stream_options: { include_usage: true },
    });
    let stop: string | null = null;
    let summed: Usage | undefined;
    let total: Usage | undefined;
    let hasText = false;
    const opened = Effect.tryPromise({
      try: () =>
        callFetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'text/event-stream',
            authorization: `Bearer ${options.apiKey}`,
          },
          body: payload,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(attemptTimeoutMs)]),
        }),
      catch: failureOfError,
    }).pipe(
      Effect.flatMap((response) => {
        if (!response.ok) {
          return Effect.fail(failureOfStatus(response.status));
        }
        return response.body
          ? Effect.succeed(response.body)
          : Effect.fail(failed('unreadable', 'Google Gemini answered a talk with no stream.'));
      }),
    );
    return Stream.fromEffect(opened).pipe(
      Stream.flatMap((stream) =>
        Stream.fromReadableStream({ evaluate: () => stream, onError: failureOfError }),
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
        if (!chunk?.choices || chunk.choices.length === 0) {
          total = usage ?? total;
          return '';
        }
        summed = plus(summed, usage);
        const [choice] = chunk.choices;
        stop = choice?.finish_reason ?? stop;
        const piece = choice?.delta?.content ?? '';
        hasText ||= piece.trim() !== '';
        return piece;
      }),
      Stream.filter((piece) => piece !== ''),
      Stream.onEnd(
        Effect.suspend(() =>
          Effect.andThen(
            stop === null ? Effect.void : chargeOf(charge, total ?? summed),
            ended(options.model, { stop, usage: total ?? summed }, request.maxTokens),
          ),
        ).pipe(
          Effect.andThen(
            Effect.suspend(() =>
              hasText ? Effect.void : Effect.fail(failed('unreadable', 'The answer held no text.')),
            ),
          ),
        ),
      ),
      Stream.tapError(logFailure(options.model)),
      Stream.ensuring(
        Effect.suspend(() => {
          controller.abort();
          return Effect.logDebug('A model talk closed', {
            model: options.model,
            ...usageOf(total ?? summed),
          });
        }),
      ),
    );
  });
}

const notConnected = failed(
  'not-connected',
  'Google Gemini has no GEMINI_API_KEY or GOOGLE_API_KEY.',
);

export function googleProviderOf(options: GoogleOptions | null): Provider {
  return options === null
    ? {
        connected: false,
        hold: Spend.googleHold,
        ask: () => Effect.fail(notConnected),
        chat: () => Stream.fail(notConnected),
      }
    : {
        connected: true,
        hold: Spend.googleHold,
        ask: (request, charge) => askWith(options, request, charge),
        chat: (request, charge) => chatWith(options, request, charge),
      };
}

/** Reads `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) and optional `GOOGLE_MODEL`. */
export const readGoogleOptions = Effect.gen(function* () {
  const settings = yield* ModelConfig.googleSettings;
  const rawKey =
    Option.getOrUndefined(Option.map(settings.geminiApiKey, Redacted.value))?.trim() ||
    Option.getOrUndefined(Option.map(settings.googleApiKey, Redacted.value))?.trim() ||
    '';
  if (!rawKey) {
    return null;
  }
  const model = Option.getOrUndefined(settings.model)?.trim() || ModelService.googleModel;
  return { apiKey: rawKey, model } satisfies GoogleOptions;
});

/** The Google Gemini provider Layer, disconnected when no key is set. */
export const GoogleLive = Layer.effect(ModelProvider)(
  readGoogleOptions.pipe(Effect.map(googleProviderOf)),
);
