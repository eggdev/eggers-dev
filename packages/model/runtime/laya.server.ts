import * as Model from '@repo/model/config/model';
import * as LayaSchemaServer from '@repo/model/runtime/laya-schema.server';
import { LayaBinding } from '@repo/model/service/decision-binding';
import type { LayaTransport } from '@repo/model/service/decision-binding';
import { DecisionModel } from '@repo/model/service/decision-model';
import type {
  DecisionBatchRequest,
  DecisionQuestion,
  DecisionRequest,
  DecisionResult,
  DecisionState,
} from '@repo/model/service/decision-model';
import { DecisionFailed } from '@repo/model/types/decision-failed';
import type { DecisionProblem } from '@repo/model/types/decision-failed';
import type { Duration } from 'effect';
import { Effect, Exit, Layer, Option } from 'effect';

const defaultMaxLen = 1024;
const defaultBatchSize = 8;
const maxBatchSize = 16;
const defaultTimeout: Duration.Input = '60 seconds';

const failed = (problem: DecisionProblem, detail: string) =>
  new DecisionFailed({ problem, detail });

function problemOfStatus(status: number): DecisionProblem {
  if (status === 429 || status === 503) {
    return 'busy';
  }
  if (status === 400 || status === 413 || status === 422) {
    return 'rejected';
  }
  return 'no-answer';
}

type RequestScope = {
  readonly controller: AbortController;
  response: Response | undefined;
  reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
};

function readResponseText(
  response: Response,
  scope: RequestScope,
  path: string,
): Effect.Effect<string, DecisionFailed> {
  return Effect.gen(function* () {
    if (!response.body) {
      return yield* Effect.tryPromise({
        try: () => response.text(),
        catch: () => failed('no-answer', `Laya response body ended early on ${path}.`),
      });
    }
    const reader = response.body.getReader();
    scope.reader = reader;
    const decoder = new TextDecoder();
    let text = '';
    while (true) {
      const chunk = yield* Effect.tryPromise({
        try: () => reader.read(),
        catch: () => failed('no-answer', `Laya response body ended early on ${path}.`),
      });
      if (chunk.done) {
        break;
      }
      if (chunk.value) {
        text += decoder.decode(chunk.value, { stream: true });
      }
    }
    scope.reader = undefined;
    return text + decoder.decode();
  });
}

function cancelStream(target: { cancel: () => Promise<unknown> } | null | undefined) {
  if (target) {
    Effect.runFork(
      Effect.tryPromise({
        try: () => target.cancel(),
        catch: () => failed('no-answer', 'Laya stream teardown failed.'),
      }).pipe(Effect.ignore),
    );
  }
}

function releaseRequestScope(scope: RequestScope) {
  return Effect.sync(() => {
    scope.controller.abort();
    cancelStream(scope.reader ?? scope.response?.body);
  });
}

function postJson(
  transport: LayaTransport,
  path: string,
  payload: unknown,
  within: Duration.Input,
): Effect.Effect<unknown, DecisionFailed> {
  return Effect.acquireUseRelease(
    Effect.sync((): RequestScope => ({
      controller: new AbortController(),
      response: undefined,
      reader: undefined,
    })),
    (scope) =>
      Effect.gen(function* () {
        const response = yield* Effect.tryPromise({
          try: () =>
            transport.fetch(path, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(payload),
              signal: scope.controller.signal,
            }),
          catch: () => failed('no-answer', `Laya transport failed calling ${path}.`),
        });
        scope.response = response;
        if (!response.ok) {
          cancelStream(response.body);
          return yield* failed(
            problemOfStatus(response.status),
            `Laya answered ${response.status} on ${path}.`,
          );
        }
        const text = yield* readResponseText(response, scope, path);
        return yield* Effect.try({
          try: (): unknown => JSON.parse(text),
          catch: () => failed('unreadable', `Laya returned invalid JSON on ${path}.`),
        });
      }),
    (scope, exit) => (Exit.isFailure(exit) ? releaseRequestScope(scope) : Effect.void),
  ).pipe(
    Effect.timeoutOrElse({
      duration: within,
      orElse: () => Effect.fail(failed('no-answer', `Laya did not answer ${path} in time.`)),
    }),
  );
}

const logFailure = ({ problem, detail }: DecisionFailed) =>
  Effect.logWarning('A decision call failed', {
    model: LayaSchemaServer.layaModelName,
    problem,
    detail,
  });

/** Constructs a live `DecisionModel` service backed by `transport`. */
export function layaDecisionWith(
  transport: LayaTransport,
  options: { readonly within?: Duration.Input; readonly batchSize?: number } = {},
) {
  const within = options.within ?? defaultTimeout;
  const requested = options.batchSize;
  const batchSize =
    requested !== undefined && Number.isFinite(requested)
      ? Math.min(maxBatchSize, Math.max(1, Math.floor(requested)))
      : defaultBatchSize;

  const decide = (request: DecisionRequest): Effect.Effect<DecisionResult, DecisionFailed> =>
    postJson(
      transport,
      '/v1/systemone',
      {
        state: request.state,
        questions: request.questions,
        model: LayaSchemaServer.layaModelName,
        max_len: request.maxLen ?? defaultMaxLen,
      },
      within,
    ).pipe(
      Effect.flatMap(LayaSchemaServer.decodeSingle),
      Effect.catchTag('SchemaError', () =>
        Effect.fail(failed('unreadable', 'Laya single response did not match schema.')),
      ),
      Effect.flatMap((parsed) => {
        const result = LayaSchemaServer.toDecisionResult(parsed, request.questions);
        return result
          ? Effect.succeed(result)
          : Effect.fail(failed('unreadable', 'Laya single response did not match schema.'));
      }),
      Effect.tapError(logFailure),
    );

  const decideChunk = (
    states: ReadonlyArray<DecisionState>,
    questions: Readonly<globalThis.Record<string, DecisionQuestion>>,
    maxLen: number,
  ): Effect.Effect<ReadonlyArray<DecisionResult>, DecisionFailed> =>
    postJson(
      transport,
      '/v1/systemone/batch',
      { states, questions, model: LayaSchemaServer.layaModelName, max_len: maxLen },
      within,
    ).pipe(
      Effect.flatMap(LayaSchemaServer.decodeBatch),
      Effect.catchTag('SchemaError', () =>
        Effect.fail(failed('unreadable', 'Laya batch response count did not match.')),
      ),
      Effect.flatMap((parsed) => {
        if (parsed.results.length !== states.length) {
          return Effect.fail(failed('unreadable', 'Laya batch response count did not match.'));
        }
        const results = parsed.results.map((item) =>
          LayaSchemaServer.toDecisionResult(item, questions),
        );
        const valid = results.filter((item): item is DecisionResult => item !== null);
        return valid.length === results.length
          ? Effect.succeed(valid)
          : Effect.fail(failed('unreadable', 'Laya batch item did not match schema.'));
      }),
    );

  const decideBatch = (
    request: DecisionBatchRequest,
  ): Effect.Effect<ReadonlyArray<DecisionResult>, DecisionFailed> =>
    Effect.gen(function* () {
      if (request.states.length === 0) {
        return [];
      }
      const maxLen = request.maxLen ?? defaultMaxLen;
      const out: DecisionResult[] = [];
      for (let start = 0; start < request.states.length; start += batchSize) {
        const chunk = request.states.slice(start, start + batchSize);
        const chunkResults = yield* decideChunk(chunk, request.questions, maxLen);
        out.push(...chunkResults);
      }
      return out;
    }).pipe(Effect.tapError(logFailure));

  return { connected: true, decide, decideBatch };
}

/** HTTP transport calling a configured `LAYA_BASE_URL` directly (local dev / workerd tests). */
export function layaHttpTransport(baseUrl: string): LayaTransport | null {
  const trimmed = baseUrl.trim();
  if (trimmed === '') {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  const prefix = `${parsed.origin}${parsed.pathname.replace(/\/+$/u, '')}`;
  return {
    fetch: (path, init) => fetch(`${prefix}${path}`, init),
  };
}

const disconnected = (detail: string) =>
  Layer.succeed(DecisionModel)({
    connected: false,
    decide: () => Effect.fail(failed('not-connected', detail)),
    decideBatch: () => Effect.fail(failed('not-connected', detail)),
  });

/**
 * The live rapid-decision provider: `LAYA_BASE_URL` when set (dev/testing),
 * else the Cloudflare Container `LayaBinding`, or disconnected when
 * `DECISION_PROVIDER` is `off` or no transport is available.
 */
export const DecisionModelLive = Layer.unwrap(
  Effect.gen(function* () {
    const provider = yield* Model.decisionProvider;
    if (provider === 'off') {
      return disconnected('DECISION_PROVIDER is off.');
    }
    const baseUrl = Option.getOrUndefined((yield* Model.layaSettings).baseUrl) ?? '';
    const transport = layaHttpTransport(baseUrl) ?? (yield* LayaBinding);
    if (!transport) {
      return disconnected('No Laya transport is configured.');
    }
    return Layer.succeed(DecisionModel)(layaDecisionWith(transport));
  }),
);
