import { describe, expect, test } from 'bun:test';

import * as Budget from '@repo/model/contract/budget';
import * as ModelServer from '@repo/model/runtime/model.server';
import * as OpenAiServer from '@repo/model/runtime/openai.server';
import { AiBinding } from '@repo/model/service/ai-binding';
import type { WorkersAi } from '@repo/model/service/ai-binding';
import * as ModelService from '@repo/model/service/model';
import type { ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import type { Provider } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import * as WorkersAiTesting from '@repo/model/testing/workers-ai';
import { ModelFailed } from '@repo/model/types/model-failed';
import type { ModelProblem } from '@repo/model/types/model-failed';
import { ConfigProvider, Effect, Layer, Schema, Stream } from 'effect';

const request: ModelRequest<{ readonly score: number }> = {
  instructions: 'Answer JSON.',
  context: 'Public context.',
  question: 'Score this.',
  schema: { type: 'object', properties: { score: { type: 'number' } }, required: ['score'] },
  decode: Schema.decodeUnknownOption(Schema.Struct({ score: Schema.Number })),
  maxTokens: 256,
  effort: 'low',
};

const chatRequest: ModelChatRequest = {
  instructions: 'Answer as Brendan.',
  context: 'Public context.',
  turns: [],
  said: 'Hello',
  maxTokens: 512,
  effort: 'low',
};

const noCharge = () => Effect.void;

const failingOpenAi = (problem: ModelProblem): Provider => ({
  connected: true,
  hold: Spend.openaiHold,
  ask: () => Effect.fail(new ModelFailed({ problem, detail: 'spark failed' })),
  chat: () => Stream.fail(new ModelFailed({ problem, detail: 'spark failed' })),
});

const workersAiFallback: Provider = {
  connected: true,
  hold: Spend.workersAiHold,
  ask: (_req, charge) =>
    charge(0.002).pipe(
      Effect.as({
        output: { score: 7 } as never,
        usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 },
      }),
    ),
  chat: (_req, charge) =>
    Stream.concat(
      Stream.make('from workers-ai'),
      Stream.fromEffect(charge(0.002)).pipe(Stream.drain),
    ),
};

const runModelLive = (
  env: globalThis.Record<string, string>,
  ai: WorkersAi | null,
  store = Spend.memorySpend(),
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const model = yield* ModelService.Model;
      return {
        connected: model.connected,
        asked: yield* Effect.result(model.ask(request)),
        chatted: yield* Effect.result(Stream.runCollect(model.chat(chatRequest))),
      };
    }).pipe(
      Effect.provide(
        ModelServer.ModelLive.pipe(
          Layer.provide(Layer.succeed(AiBinding)(ai)),
          Layer.provide(Layer.succeed(Spend.ModelSpend)(store)),
          Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env }))),
        ),
      ),
    ),
  );

describe('withFallback (openai -> workers-ai)', () => {
  test('falls back on busy, no-answer, and not-connected for both ask and chat', async () => {
    for (const problem of ['busy', 'no-answer', 'not-connected'] as const) {
      const wrapped = ModelServer.withFallback(failingOpenAi(problem), workersAiFallback);
      expect(wrapped.connected).toBe(true);
      expect(wrapped.hold).toEqual(Spend.workersAiHold);
      const answer = await Effect.runPromise(wrapped.ask(request, noCharge));
      expect(answer.output).toEqual({
        score: 7,
      });
      expect(
        await Effect.runPromise(Stream.runCollect(wrapped.chat(chatRequest, noCharge))),
      ).toEqual(['from workers-ai']);
    }
  });

  test('settles $0 when openai succeeds under budgeted fallback, and Workers AI cost when it falls back', async () => {
    const okOpenAi = OpenAiServer.openAiProviderOf({
      baseUrl: 'https://llm.eggers.dev/v1',
      model: ModelService.openaiModel,
      fetch: Object.assign(
        () =>
          Promise.resolve(
            Response.json({
              choices: [{ message: { content: '{"score":9}' }, finish_reason: 'stop' }],
              usage: { prompt_tokens: 100, completion_tokens: 20 },
            }),
          ),
        { preconnect: fetch.preconnect },
      ),
    });

    const ledger = Spend.memorySpend();
    const wrapped = ModelServer.withFallback(okOpenAi, workersAiFallback);
    const budgeted = Spend.budgeted(wrapped, ledger);
    const answer = await Effect.runPromise(budgeted.ask(request));
    expect(answer.output).toEqual({ score: 9 });
    expect(await Effect.runPromise(Spend.thisMonthSpend(ledger))).toEqual({ spent: 0, held: 0 });

    const fallbackWrapped = ModelServer.withFallback(failingOpenAi('busy'), workersAiFallback);
    const fallbackBudgeted = Spend.budgeted(fallbackWrapped, ledger);
    const fallbackAnswer = await Effect.runPromise(fallbackBudgeted.ask(request));
    expect(fallbackAnswer.output).toEqual({ score: 7 });
    const fallbackSpend = await Effect.runPromise(Spend.thisMonthSpend(ledger));
    expect(fallbackSpend.spent).toBeCloseTo(0.002, 12);
  });
});

const scriptedAi = (askJson: string, chatText: string) => {
  const calls: { readonly model: string; readonly inputs: unknown }[] = [];
  const ai: WorkersAi = {
    run: (model, inputs) => {
      calls.push({ model, inputs });
      const streaming =
        typeof inputs === 'object' && inputs !== null && Reflect.get(inputs, 'stream') === true;
      if (streaming) {
        return Promise.resolve(
          WorkersAiTesting.sse([
            WorkersAiTesting.chunk({ content: chatText }, 'stop'),
            WorkersAiTesting.closing({ prompt_tokens: 20, completion_tokens: 4, neurons: 2 }),
            'data: [DONE]\n\n',
          ]).stream,
        );
      }
      return Promise.resolve(WorkersAiTesting.completion(askJson));
    },
  };
  return { ai, calls };
};

describe('ModelLive openai wiring and automatic fallback', () => {
  test('MODEL_PROVIDER=openai defaults fallback to workers-ai when OPENAI_BASE_URL is unset, and disables fallback on MODEL_FALLBACK_PROVIDER=off', async () => {
    const { ai, calls } = scriptedAi('{"score":4}', 'Fallback reply.');

    const defaulted = await runModelLive({ MODEL_PROVIDER: 'openai' }, ai);
    expect(defaulted).toMatchObject({
      connected: true,
      asked: { _tag: 'Success', success: { output: { score: 4 } } },
      chatted: { _tag: 'Success', success: ['Fallback reply.'] },
    });
    expect(calls).toHaveLength(2);

    const disabled = await runModelLive(
      { MODEL_PROVIDER: 'openai', MODEL_FALLBACK_PROVIDER: 'off' },
      ai,
    );
    expect(disabled).toMatchObject({
      connected: false,
      asked: { _tag: 'Failure', failure: { problem: 'not-connected' } },
      chatted: { _tag: 'Failure', failure: { problem: 'not-connected' } },
    });
    expect(calls).toHaveLength(2);
  });

  test('MODEL_PROVIDER=openai serves from Spark when healthy and falls back to Workers AI on 503/500/unreadable', async () => {
    let mode: 'ok' | 'busy' | 'error' | 'unreadable' = 'ok';
    let hits = 0;
    const server = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch(req) {
        hits += 1;
        if (mode === 'busy') {
          return new Response('overloaded', { status: 503 });
        }
        if (mode === 'error') {
          return new Response('down', { status: 502 });
        }
        if (mode === 'unreadable') {
          return new Response('<html>CF Access Login</html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          });
        }
        if (req.headers.get('accept') === 'text/event-stream') {
          const encoder = new TextEncoder();
          const body = new ReadableStream({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ choices: [{ delta: { content: 'From Spark.' }, finish_reason: 'stop' }] })}\n\n`,
                ),
              );
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 40, completion_tokens: 5 } })}\n\n`,
                ),
              );
              controller.enqueue(encoder.encode('data: [DONE]\n\n'));
              controller.close();
            },
          });
          return new Response(body, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          });
        }
        return Response.json({
          choices: [{ message: { content: '{"score":10}' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 40, completion_tokens: 5 },
        });
      },
    });

    try {
      const baseUrl = `http://127.0.0.1:${server.port}/v1`;
      const store = Spend.memorySpend();
      const month = Budget.monthOf(new Date());
      const { ai: unusedAi, calls: unusedCalls } = WorkersAiTesting.fakeAi(
        WorkersAiTesting.completion('{"score":1}'),
      );

      const healthy = await runModelLive(
        { MODEL_PROVIDER: 'openai', OPENAI_BASE_URL: baseUrl },
        unusedAi,
        store,
      );
      expect(healthy).toMatchObject({
        connected: true,
        asked: { _tag: 'Success', success: { output: { score: 10 } } },
        chatted: { _tag: 'Success', success: ['From Spark.'] },
      });
      expect(hits).toBe(2);
      expect(unusedCalls).toHaveLength(0);
      expect(Effect.runSync(store.month(month))).toEqual({ spent: 0, held: 0 });

      for (const nextMode of ['busy', 'error', 'unreadable'] as const) {
        mode = nextMode;
        const { ai, calls } = scriptedAi('{"score":5}', 'Workers fallback.');
        const result = await runModelLive(
          { MODEL_PROVIDER: 'openai', OPENAI_BASE_URL: baseUrl },
          ai,
        );
        expect(result).toMatchObject({
          connected: true,
          asked: { _tag: 'Success', success: { output: { score: 5 } } },
          chatted: { _tag: 'Success', success: ['Workers fallback.'] },
        });
        expect(calls).toHaveLength(2);
      }

      // MODEL_FALLBACK_PROVIDER=google with no Gemini key falls back to Workers AI when connected.
      mode = 'busy';
      const { ai: googleMissingAi, calls: googleMissingCalls } = scriptedAi(
        '{"score":6}',
        'Workers after missing Google.',
      );
      const googleMissing = await runModelLive(
        {
          MODEL_PROVIDER: 'openai',
          MODEL_FALLBACK_PROVIDER: 'google',
          OPENAI_BASE_URL: baseUrl,
        },
        googleMissingAi,
      );
      expect(googleMissing).toMatchObject({
        connected: true,
        asked: { _tag: 'Success', success: { output: { score: 6 } } },
        chatted: { _tag: 'Success', success: ['Workers after missing Google.'] },
      });
      expect(googleMissingCalls).toHaveLength(2);
    } finally {
      await server.stop(true);
    }
  });
});
