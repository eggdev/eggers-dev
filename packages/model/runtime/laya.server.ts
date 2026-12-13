import { decisionProvider, layaSettings } from '@repo/model/config/model';
import { LayaBinding } from '@repo/model/service/decision-binding';
import type { LayaTransport } from '@repo/model/service/decision-binding';
import { DecisionModel } from '@repo/model/service/decision-model';
import type {
  DecisionAnswer,
  DecisionBatchRequest,
  DecisionQuestion,
  DecisionRequest,
  DecisionResult,
  DecisionState,
} from '@repo/model/service/decision-model';
import { DecisionFailed } from '@repo/model/types/decision-failed';
import type { DecisionProblem } from '@repo/model/types/decision-failed';
import type { Duration } from 'effect';
import { Effect, Layer, Option, Schema } from 'effect';

/** Laya checkpoint used in both scraping triage and single-job screening. */
const layaModelName = 'multilingual';

const defaultMaxLen = 1024;
const defaultBatchSize = 8;
const maxBatchSize = 16;
const defaultTimeout: Duration.Input = '60 seconds';

const failed = (problem: DecisionProblem, detail: string) =>
  new DecisionFailed({ problem, detail });

const RawNoulAnswer = Schema.Struct({
  type: Schema.Literal('noul'),
  noul: Schema.Number,
  confidence: Schema.Number,
  answer_confidence: Schema.optional(Schema.Number),
});

const RawScoreAnswer = Schema.Struct({
  type: Schema.Literal('score'),
  score: Schema.Number,
  probabilities: Schema.Record(Schema.String, Schema.Number),
  confidence: Schema.Number,
  answer_confidence: Schema.optional(Schema.Number),
});

const RawChoiceAnswer = Schema.Struct({
  type: Schema.Literal('choice'),
  choice: Schema.String,
  probabilities: Schema.Record(Schema.String, Schema.Number),
  confidence: Schema.Number,
  answer_confidence: Schema.optional(Schema.Number),
});

const RawAnswer = Schema.Union([RawNoulAnswer, RawScoreAnswer, RawChoiceAnswer]);

const RawUsage = Schema.Struct({
  input_tokens: Schema.optional(Schema.Number),
  output_tokens: Schema.optional(Schema.Number),
});

const RawSingleResponse = Schema.Struct({
  model: Schema.optional(Schema.String),
  answers: Schema.Record(Schema.String, RawAnswer),
  usage: Schema.optional(Schema.NullOr(RawUsage)),
});

const RawBatchResponse = Schema.Struct({
  results: Schema.Array(RawSingleResponse),
});

const decodeSingle = Schema.decodeUnknownOption(RawSingleResponse);
const decodeBatch = Schema.decodeUnknownOption(RawBatchResponse);

function validProbabilities(record: Readonly<Record<string, number>>): boolean {
  const values = Object.values(record);
  return (
    values.length > 0 &&
    values.every((value) => Number.isFinite(value) && value >= 0 && value <= 1) &&
    values.some((value) => value > 0)
  );
}

function validChoiceLabel(
  criteria: Readonly<Record<string, string>> | ReadonlyArray<string>,
  choice: string,
): boolean {
  return Array.isArray(criteria) ? criteria.includes(choice) : Object.hasOwn(criteria, choice);
}

function normalizedAnswer(
  raw: typeof RawAnswer.Type,
  question: DecisionQuestion,
): DecisionAnswer | null {
  const answerConfidence = raw.answer_confidence ?? raw.confidence;
  if (
    raw.type !== question.type ||
    !Number.isFinite(raw.confidence) ||
    !Number.isFinite(answerConfidence)
  ) {
    return null;
  }
  if (raw.type === 'noul') {
    return Number.isFinite(raw.noul)
      ? { type: 'noul', noul: raw.noul, confidence: raw.confidence, answerConfidence }
      : null;
  }
  if (question.type === 'score' && raw.type === 'score') {
    if (!Number.isFinite(raw.score) || !validProbabilities(raw.probabilities)) {
      return null;
    }
    const { answer_confidence: _ac, ...rest } = raw;
    return { ...rest, answerConfidence };
  }
  if (question.type === 'choice' && raw.type === 'choice') {
    if (
      !validChoiceLabel(question.criteria, raw.choice) ||
      !validProbabilities(raw.probabilities) ||
      !Object.hasOwn(raw.probabilities, raw.choice)
    ) {
      return null;
    }
    const { answer_confidence: _ac, ...rest } = raw;
    return { ...rest, answerConfidence };
  }
  return null;
}

function toDecisionResult(
  raw: typeof RawSingleResponse.Type,
  questions: Readonly<Record<string, DecisionQuestion>>,
): DecisionResult | null {
  const answers: Record<string, DecisionAnswer> = {};
  for (const [qid, question] of Object.entries(questions)) {
    const entry = Object.hasOwn(raw.answers, qid) ? raw.answers[qid] : undefined;
    const normalized = entry ? normalizedAnswer(entry, question) : null;
    if (!normalized) {
      return null;
    }
    answers[qid] = normalized;
  }
  const inputTokens = raw.usage?.input_tokens ?? 0;
  const outputTokens = raw.usage?.output_tokens ?? 0;
  return {
    model: raw.model ?? layaModelName,
    answers,
    usage: {
      inputTokens: Number.isFinite(inputTokens) ? inputTokens : 0,
      outputTokens: Number.isFinite(outputTokens) ? outputTokens : 0,
    },
  };
}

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

function releaseRequestScope(scope: RequestScope) {
  return Effect.gen(function* () {
    scope.controller.abort();
    const target = scope.reader ?? scope.response?.body;
    if (target) {
      yield* Effect.tryPromise({
        try: () => target.cancel(),
        catch: () => failed('no-answer', 'Laya stream teardown failed.'),
      }).pipe(Effect.ignore);
    }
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
          yield* Effect.tryPromise({
            try: () => response.body?.cancel() ?? Promise.resolve(),
            catch: () => failed('no-answer', `Laya answered ${response.status} on ${path}.`),
          }).pipe(Effect.ignore);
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
    (scope, exit) => (exit._tag === 'Failure' ? releaseRequestScope(scope) : Effect.void),
  ).pipe(
    Effect.timeoutOrElse({
      duration: within,
      orElse: () => Effect.fail(failed('no-answer', `Laya did not answer ${path} in time.`)),
    }),
  );
}

const logFailure = ({ problem, detail }: DecisionFailed) =>
  Effect.logWarning('A decision call failed', { model: layaModelName, problem, detail });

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
        model: layaModelName,
        max_len: request.maxLen ?? defaultMaxLen,
      },
      within,
    ).pipe(
      Effect.flatMap((json) => {
        const parsed = Option.getOrUndefined(decodeSingle(json));
        const result = parsed ? toDecisionResult(parsed, request.questions) : null;
        return result
          ? Effect.succeed(result)
          : Effect.fail(failed('unreadable', 'Laya single response did not match schema.'));
      }),
      Effect.tapError(logFailure),
    );

  const decideChunk = (
    states: ReadonlyArray<DecisionState>,
    questions: Readonly<Record<string, DecisionQuestion>>,
    maxLen: number,
  ): Effect.Effect<ReadonlyArray<DecisionResult>, DecisionFailed> =>
    postJson(
      transport,
      '/v1/systemone/batch',
      { states, questions, model: layaModelName, max_len: maxLen },
      within,
    ).pipe(
      Effect.flatMap((json) => {
        const parsed = Option.getOrUndefined(decodeBatch(json));
        if (!parsed || parsed.results.length !== states.length) {
          return Effect.fail(failed('unreadable', 'Laya batch response count did not match.'));
        }
        const results: Array<DecisionResult> = [];
        for (const item of parsed.results) {
          const decoded = toDecisionResult(item, questions);
          if (!decoded) {
            return Effect.fail(failed('unreadable', 'Laya batch item did not match schema.'));
          }
          results.push(decoded);
        }
        return Effect.succeed(results);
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
      const out: Array<DecisionResult> = [];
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
    const provider = yield* decisionProvider;
    if (provider === 'off') {
      return disconnected('DECISION_PROVIDER is off.');
    }
    const baseUrl = Option.getOrUndefined((yield* layaSettings).baseUrl) ?? '';
    const transport = layaHttpTransport(baseUrl) ?? (yield* LayaBinding);
    if (!transport) {
      return disconnected('No Laya transport is configured.');
    }
    return Layer.succeed(DecisionModel)(layaDecisionWith(transport));
  }),
);
