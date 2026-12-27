import type { ModelChatRequest } from '@repo/model/service/model';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { Effect, Option, Schema, Stream } from 'effect';

const failed = (problem: ModelProblem, detail: string) => new ModelFailed({ problem, detail });

const Usage = Schema.Struct({
  neurons: Schema.optional(Schema.NullOr(Schema.Number)),
  prompt_tokens: Schema.optional(Schema.Number),
  completion_tokens: Schema.optional(Schema.Number),
  prompt_tokens_details: Schema.optional(
    Schema.NullOr(Schema.Struct({ cached_tokens: Schema.optional(Schema.NullOr(Schema.Number)) })),
  ),
});
export type Usage = typeof Usage.Type;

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
export const completionOf = (raw: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Completion)(raw));

const Usages = Schema.Struct({ usage: Schema.optional(Schema.NullOr(Usage)) });

/** The usage of an answer or an event, read apart from its text, or undefined when it has none. */
export const usageIn = (raw: unknown) =>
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

/** How a call ended: the last finish reason the model named, and its usage. */
type End = { readonly stop: string | null; readonly usage: Usage | undefined };

/**
 * Logs the end of a call, and fails when the answer is not whole. Only
 * `stop`, the model's own end of its turn, is whole. A filter is `refused`.
 * A stop at the token limit, as `length` or as many output tokens as it may
 * write, its thinking included, is `too-long`. No finish reason at all is
 * `no-answer`, and any other reason `unreadable`.
 */
export const ended = (model: string, { stop, usage }: End, maxTokens: number) => {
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

export const logFailure =
  (model: string) =>
  ({ problem, detail }: ModelFailed) =>
    Effect.logWarning('A model call failed', { model, problem, detail });

/** JSON text, parsed. The error of JSON.parse can quote the text, so it is not kept. */
export const parse = (text: string, detail: string) =>
  Effect.try({ try: (): unknown => JSON.parse(text), catch: () => failed('unreadable', detail) });

/**
 * The messages of a prompt: the instructions as the system message, then the
 * context and the first message in one user message, then each later turn.
 */
export function messagesOf(request: ModelChatRequest) {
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

/** Streams OpenAI-compatible text events and settles a finished call's usage. */
export function completionStream(
  model: string,
  maxTokens: number,
  controller: AbortController,
  opened: Effect.Effect<ReadableStream<Uint8Array>, ModelFailed>,
  onError: (error: unknown) => ModelFailed,
  chargeUsage: (usage: Usage | undefined) => Effect.Effect<void>,
  usageMode: 'cumulative' | 'chunk-deltas',
): Stream.Stream<string, ModelFailed> {
  let stop: string | null = null;
  let chunkUsage: Usage | undefined;
  let total: Usage | undefined;
  let text = false;
  // The stream of the body cancels its reader when it ends, early too.
  return Stream.fromEffect(opened).pipe(
    Stream.flatMap((body) => Stream.fromReadableStream({ evaluate: () => body, onError })),
    Stream.decodeText,
    Stream.splitLines,
    Stream.map((line) => /^data:\s?(.*)$/u.exec(line.trim())?.[1] ?? ''),
    Stream.takeWhile((data) => data !== '[DONE]'),
    Stream.filter((data) => data !== ''),
    Stream.mapEffect((data) => parse(data, 'An event of the stream was not JSON.')),
    Stream.map((raw) => {
      const usage = usageIn(raw);
      const chunk = completionOf(raw);
      if (!chunk?.choices || (usageMode === 'cumulative' && chunk.choices.length === 0)) {
        total = usage ?? total;
        return '';
      }
      if (usage) {
        // Google reports cumulative snapshots. Workers AI reports per-event deltas.
        chunkUsage = usageMode === 'cumulative' ? usage : plus(chunkUsage, usage);
      }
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
          stop === null
            ? Effect.void
            : chargeUsage(total ?? (usageMode === 'cumulative' ? chunkUsage : undefined)),
          ended(model, { stop, usage: total ?? chunkUsage }, maxTokens),
        ),
      ).pipe(
        Effect.andThen(
          Effect.suspend(() =>
            text ? Effect.void : Effect.fail(failed('unreadable', 'The answer held no text.')),
          ),
        ),
      ),
    ),
    Stream.tapError(logFailure(model)),
    Stream.ensuring(
      Effect.suspend(() => {
        controller.abort();
        return Effect.logDebug('A model talk closed', {
          model,
          ...usageOf(total ?? chunkUsage),
        });
      }),
    ),
  );
}
