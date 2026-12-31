import * as ModelConfig from '@repo/model/config/model';
import * as Completion from '@repo/model/runtime/openai-completion.server';
import * as ModelService from '@repo/model/service/model';
import type { ModelAnswer, ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import { ModelProvider } from '@repo/model/service/provider';
import type { Charge, Provider } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Layer, Option, Redacted, Stream } from 'effect';

/**
 * Self-hosted or generic OpenAI-compatible HTTP model provider
 * (`MODEL_PROVIDER=openai`), targeting Spark `muse-glimmer-1.5-30b` behind
 * Cloudflare Access with zero extra SDK dependencies. Nothing here logs
 * secrets, prompts, reasoning, or answers.
 */

const askTimeoutMs = 75_000;
const chatOpenTimeoutMs = 20_000;

const failed = (problem: ModelProblem, detail: string) => new ModelFailed({ problem, detail });

const notConnected = failed(
  'not-connected',
  'OpenAI-compatible provider has no valid OPENAI_BASE_URL.',
);

function normalizeEndpoint(baseUrl: string): string | null {
  const trimmed = baseUrl.trim();
  if (trimmed === '') {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    // Reject malformed URLs so the provider stays disconnected.
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  const pathname = parsed.pathname.replace(/\/+$/u, '');
  const fullPath = pathname.endsWith('/chat/completions')
    ? pathname
    : `${pathname}/chat/completions`;
  return `${parsed.origin}${fullPath}${parsed.search}`;
}

export type OpenAiOptions = {
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey?: string;
  readonly cfAccessClientId?: string;
  readonly cfAccessClientSecret?: string;
  readonly fetch?: typeof globalThis.fetch;
};

function headersOf(
  options: OpenAiOptions,
  extra: Readonly<globalThis.Record<string, string>> = {},
): globalThis.Record<string, string> {
  const headers: globalThis.Record<string, string> = {
    'content-type': 'application/json',
    'user-agent': 'eggers-dev-api/1.0',
    ...extra,
  };
  const apiKey = options.apiKey?.trim();
  if (apiKey) {
    headers['authorization'] = `Bearer ${apiKey}`;
  }
  const clientId = options.cfAccessClientId?.trim();
  const clientSecret = options.cfAccessClientSecret?.trim();
  if (clientId && clientSecret) {
    headers['CF-Access-Client-Id'] = clientId;
    headers['CF-Access-Client-Secret'] = clientSecret;
  }
  return headers;
}

export function failureOfStatus(status: number): ModelFailed {
  if (status === 401 || status === 403 || status === 402) {
    return failed('key-refused', `The OpenAI-compatible provider answered with status ${status}.`);
  }
  if (status === 429 || status === 503 || status === 529) {
    return failed('busy', `The OpenAI-compatible provider answered with status ${status}.`);
  }
  if (status === 413) {
    return failed('too-long', `The OpenAI-compatible provider answered with status ${status}.`);
  }
  if (status === 400 || status === 404) {
    return failed('rejected', `The OpenAI-compatible provider answered with status ${status}.`);
  }
  return failed('no-answer', `The OpenAI-compatible provider answered with status ${status}.`);
}

function failureOfError(error: unknown): ModelFailed {
  if (error instanceof ModelFailed) {
    return error;
  }
  return failed('no-answer', 'The call to the OpenAI-compatible provider failed before an answer.');
}

const chargeOf = (charge: Charge) => charge(Spend.openaiCostOf());

const stripCodeFence = (text: string): string => {
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/iu.exec(text);
  return match ? (match[1]?.trim() ?? text) : text;
};

export function askWith<A>(
  options: OpenAiOptions,
  request: ModelRequest<A>,
  charge: Charge,
): Effect.Effect<ModelAnswer<A>, ModelFailed> {
  const endpoint = normalizeEndpoint(options.baseUrl);
  if (endpoint === null) {
    return Effect.fail(notConnected);
  }
  const callFetch = options.fetch ?? globalThis.fetch;
  const body = JSON.stringify({
    model: options.model,
    messages: Completion.messagesOf({ ...request, turns: [], said: request.question }),
    max_tokens: request.maxTokens,
    reasoning_effort: request.effort,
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
          headers: headersOf(options),
          body,
          signal: AbortSignal.any([signal, AbortSignal.timeout(askTimeoutMs)]),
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
    const raw = yield* Completion.parse(rawText, 'The answer was not JSON.');
    const usage = Completion.usageIn(raw);
    const [choice] = Completion.completionOf(raw)?.choices ?? [];
    const counts = yield* Completion.ended(
      options.model,
      { stop: choice?.finish_reason ?? null, usage },
      request.maxTokens,
    );
    const text = stripCodeFence(choice?.message?.content?.trim() ?? '');
    if (text === '') {
      return yield* failed('unreadable', 'The answer held no text.');
    }
    const json = yield* Completion.parse(text, 'The answer content was not JSON.');
    return yield* Option.match(request.decode(json), {
      onNone: () => Effect.fail(failed('unreadable', 'The answer was not in the shape asked for.')),
      onSome: (output) => chargeOf(charge).pipe(Effect.as({ output, usage: counts })),
    });
  }).pipe(Effect.tapError(Completion.logFailure(options.model)));
}

export function chatWith(
  options: OpenAiOptions,
  request: ModelChatRequest,
  charge: Charge,
): Stream.Stream<string, ModelFailed> {
  const endpoint = normalizeEndpoint(options.baseUrl);
  if (endpoint === null) {
    return Stream.fail(notConnected);
  }
  const callFetch = options.fetch ?? globalThis.fetch;
  return Stream.suspend(() => {
    const controller = new AbortController();
    const payload = JSON.stringify({
      model: options.model,
      messages: Completion.messagesOf(request),
      max_tokens: request.maxTokens,
      reasoning_effort: request.effort,
      stream: true,
      stream_options: { include_usage: true },
    });
    const opened = Effect.tryPromise({
      try: (signal) =>
        callFetch(endpoint, {
          method: 'POST',
          headers: headersOf(options, { accept: 'text/event-stream' }),
          body: payload,
          signal: AbortSignal.any([controller.signal, signal]),
        }),
      catch: failureOfError,
    }).pipe(
      Effect.timeoutOrElse({
        duration: chatOpenTimeoutMs,
        orElse: () =>
          Effect.fail(failed('no-answer', 'The OpenAI-compatible stream did not open in time.')),
      }),
      Effect.flatMap((response) => {
        if (!response.ok) {
          return Effect.fail(failureOfStatus(response.status));
        }
        return response.body
          ? Effect.succeed(response.body)
          : Effect.fail(
              failed(
                'unreadable',
                'The OpenAI-compatible provider answered a talk with no stream.',
              ),
            );
      }),
    );
    return Completion.completionStream(
      options.model,
      request.maxTokens,
      controller,
      opened,
      failureOfError,
      () => chargeOf(charge),
      'cumulative',
    );
  });
}

export function openAiProviderOf(options: OpenAiOptions | null): Provider {
  const endpoint = options === null ? null : normalizeEndpoint(options.baseUrl);
  if (options === null || endpoint === null) {
    return {
      connected: false,
      hold: Spend.openaiHold,
      ask: () => Effect.fail(notConnected),
      chat: () => Stream.fail(notConnected),
    };
  }
  const normalized: OpenAiOptions = { ...options, baseUrl: endpoint };
  return {
    connected: true,
    hold: Spend.openaiHold,
    ask: (request, charge) => askWith(normalized, request, charge),
    chat: (request, charge) => chatWith(normalized, request, charge),
  };
}

/**
 * Reads `OPENAI_BASE_URL`, optional `OPENAI_MODEL`, optional `OPENAI_API_KEY`,
 * and optional Cloudflare Access service token credentials.
 */
export const readOpenAiOptions = Effect.gen(function* () {
  const settings = yield* ModelConfig.openaiSettings;
  const rawBaseUrl = Option.getOrUndefined(settings.baseUrl) ?? '';
  const baseUrl = normalizeEndpoint(rawBaseUrl);
  if (baseUrl === null) {
    return null;
  }
  const model = Option.getOrUndefined(settings.model)?.trim() || ModelService.openaiModel;
  const apiKey = Option.getOrUndefined(Option.map(settings.apiKey, Redacted.value))?.trim() || '';
  const cfAccessClientId =
    Option.getOrUndefined(Option.map(settings.cfAccessClientId, Redacted.value))?.trim() || '';
  const cfAccessClientSecret =
    Option.getOrUndefined(Option.map(settings.cfAccessClientSecret, Redacted.value))?.trim() || '';
  return {
    baseUrl,
    model,
    ...(apiKey ? { apiKey } : {}),
    ...(cfAccessClientId ? { cfAccessClientId } : {}),
    ...(cfAccessClientSecret ? { cfAccessClientSecret } : {}),
  } satisfies OpenAiOptions;
});

/** The OpenAI-compatible provider Layer, disconnected when `OPENAI_BASE_URL` is missing or invalid. */
export const OpenAiLive = Layer.effect(ModelProvider)(
  readOpenAiOptions.pipe(Effect.map(openAiProviderOf)),
);
