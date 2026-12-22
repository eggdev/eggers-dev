import type { WorkersAi, WorkersAiOptions } from '@repo/model/service/ai-binding';
import * as ModelService from '@repo/model/service/model';

/**
 * Workers AI in the shapes that the live model answers, for the tests of
 * the binding's model: a fake `AI` binding, a stream of Server-Sent Events,
 * and the chat completion and stream chunks that DeepSeek V4.1 Flash sends,
 * its reasoning beside its content. No test calls Workers AI.
 */

/** One call of the fake binding: the model it named, its inputs and its options. */
type Call = {
  readonly model: string;
  readonly inputs: unknown;
  readonly options: WorkersAiOptions | undefined;
};

/** A fake `AI` binding: each call records itself and takes `answer`, or fails with `error`. */
export function fakeAi(answer: unknown, error?: string) {
  const calls: Call[] = [];
  const ai: WorkersAi = {
    run: (model, inputs, options) => {
      calls.push({ model, inputs, options });
      return error === undefined ? Promise.resolve(answer) : Promise.reject(new Error(error));
    },
  };
  return { ai, calls };
}

/** A stream of Server-Sent Events that sends `chunks`, then ends, or stays open. It records a cancel. */
export function sse(chunks: ReadonlyArray<string>, open = false) {
  const state = { cancelled: false };
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      if (!open) {
        controller.close();
      }
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { stream, state };
}

/** One event of a stream. */
export const event = (data: globalThis.Record<string, unknown>) =>
  `data: ${JSON.stringify(data)}\n\n`;

const defaultUsage = { prompt_tokens: 50, completion_tokens: 6 };

/** A chat completion, in the shape the model answers: the reasoning beside the content. */
export function completion(
  content: string | null,
  finish = 'stop',
  usage: globalThis.Record<string, unknown> = defaultUsage,
) {
  return {
    id: 'chatcmpl-1',
    object: 'chat.completion',
    model: ModelService.workersAiModel,
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content,
          reasoning: 'Robin wants a score. The bank says Robin led the night shift.',
          reasoning_content: 'Robin wants a score. The bank says Robin led the night shift.',
        },
        finish_reason: finish,
      },
    ],
    usage: { prompt_tokens_details: { cached_tokens: 0 }, neurons: 12, ...usage },
  };
}

/** One chunk of the stream, with the tokens that it counts by itself. */
export const chunk = (
  delta: globalThis.Record<string, unknown>,
  finish: string | null = null,
  completionTokens = 1,
) =>
  event({
    object: 'chat.completion.chunk',
    choices: [{ index: 0, delta, finish_reason: finish }],
    usage: {
      prompt_tokens: 0,
      completion_tokens: completionTokens,
      prompt_tokens_details: { cached_tokens: 0 },
    },
  });

/** The closing event of Workers AI: no choices, the usage of the whole call. */
export const closing = (usage: globalThis.Record<string, unknown>) =>
  event({ response: '', usage });

/** A chunk of reasoning only, which must never reach the caller. */
export const thinking = (text: string) => chunk({ reasoning: text, reasoning_content: text });
