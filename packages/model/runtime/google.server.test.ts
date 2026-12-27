import { describe, expect, test } from 'bun:test';

import * as GoogleServer from '@repo/model/runtime/google.server';
import * as ModelServer from '@repo/model/runtime/model.server';
import type { ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import type { Provider } from '@repo/model/service/provider';
import * as Spend from '@repo/model/service/spend';
import { ModelFailed } from '@repo/model/types/model-failed';
import { Effect, Schema, Stream } from 'effect';

const request: ModelRequest<{ readonly ok: boolean }> = {
  instructions: 'Answer JSON.',
  context: 'Public context.',
  question: 'Check.',
  schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
  decode: Schema.decodeUnknownOption(Schema.Struct({ ok: Schema.Boolean })),
  maxTokens: 256,
  effort: 'low',
};

const chatRequest: ModelChatRequest = {
  instructions: 'Answer as Brendan.',
  context: 'Public context.',
  turns: [],
  said: 'Hi',
  maxTokens: 512,
  effort: 'low',
};

const noCharge = () => Effect.void;

const sseResponse = (events: ReadonlyArray<string>) =>
  new Response(
    new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        for (const event of events) {
          controller.enqueue(encoder.encode(`data: ${event}\n\n`));
        }
        controller.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );

const asFetch = (
  fn: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): typeof fetch => Object.assign(fn, { preconnect: fetch.preconnect });

const fakeJsonFetch = asFetch(() =>
  Promise.resolve(
    Response.json({
      choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: 1000,
        completion_tokens: 100,
        prompt_tokens_details: { cached_tokens: 200 },
      },
    }),
  ),
);

const fakeSseFetch = asFetch(() =>
  Promise.resolve(
    sseResponse([
      JSON.stringify({ choices: [{ delta: { content: 'Hello ' }, finish_reason: null }] }),
      JSON.stringify({ choices: [{ delta: { content: 'world.' }, finish_reason: 'stop' }] }),
      JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20 } }),
      '[DONE]',
    ]),
  ),
);

const failingProvider = (problem: ModelFailed['problem']): Provider => ({
  connected: true,
  hold: Spend.workersAiHold,
  ask: () => Effect.fail(new ModelFailed({ problem, detail: 'primary failed' })),
  chat: () => Stream.fail(new ModelFailed({ problem, detail: 'primary failed' })),
});

const googleFallback: Provider = {
  connected: true,
  hold: Spend.googleHold,
  ask: () =>
    Effect.succeed({
      output: { ok: true } as never,
      usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
    }),
  chat: () => Stream.make('from google'),
};

describe('Google Gemini provider', () => {
  test('ask decodes structured JSON and charges standard token usage', async () => {
    const charged: number[] = [];
    const result = await Effect.runPromise(
      GoogleServer.askWith(
        { apiKey: 'test-key', model: 'gemini-3.8-flash', fetch: fakeJsonFetch },
        request,
        (usd) =>
          Effect.sync(() => {
            charged.push(usd);
          }),
      ),
    );
    expect(result.output).toEqual({ ok: true });
    expect(result.usage).toEqual({
      inputTokens: 800,
      outputTokens: 100,
      cacheReadTokens: 200,
      cacheWriteTokens: 0,
    });
    expect(charged[0]).toBeCloseTo((800 * 1.5 + 200 * 0.15 + 100 * 7.5) / 1e6, 12);
  });

  test('chat streams SSE text chunks and settles usage at end', async () => {
    const charged: number[] = [];
    const chunks = await Effect.runPromise(
      Stream.runCollect(
        GoogleServer.chatWith(
          { apiKey: 'test-key', model: 'gemini-3.8-flash', fetch: fakeSseFetch },
          chatRequest,
          (usd) =>
            Effect.sync(() => {
              charged.push(usd);
            }),
        ),
      ),
    );
    expect(chunks.join('')).toBe('Hello world.');
    expect(charged[0]).toBeCloseTo((100 * 1.5 + 20 * 7.5) / 1e6, 12);
  });

  test('maps HTTP statuses to model problems', () => {
    expect(GoogleServer.failureOfStatus(401).problem).toBe('key-refused');
    expect(GoogleServer.failureOfStatus(429).problem).toBe('busy');
    expect(GoogleServer.failureOfStatus(400).problem).toBe('rejected');
    expect(GoogleServer.failureOfStatus(503).problem).toBe('no-answer');
  });
});

describe('withFallback', () => {
  test('falls back on availability errors and holds the max price', async () => {
    const wrapped = ModelServer.withFallback(failingProvider('busy'), googleFallback);
    expect(wrapped.hold).toEqual(Spend.googleHold);
    const out = await Effect.runPromise(wrapped.ask(request, noCharge));
    expect(out.output).toEqual({ ok: true });
    const chunks = await Effect.runPromise(Stream.runCollect(wrapped.chat(chatRequest, noCharge)));
    expect(chunks).toEqual(['from google']);
  });

  test('does not fall back on non-availability errors or after partial output', async () => {
    const refused = ModelServer.withFallback(failingProvider('refused'), googleFallback);
    const askRes = await Effect.runPromise(Effect.result(refused.ask(request, noCharge)));
    expect(askRes).toMatchObject({ _tag: 'Failure', failure: { problem: 'refused' } });

    const partial: Provider = {
      ...failingProvider('no-answer'),
      chat: () =>
        Stream.concat(
          Stream.make('started'),
          Stream.fail(new ModelFailed({ problem: 'no-answer', detail: 'dropped' })),
        ),
    };
    const wrapped = ModelServer.withFallback(partial, googleFallback);
    const chatRes = await Effect.runPromise(
      Effect.result(Stream.runCollect(wrapped.chat(chatRequest, noCharge))),
    );
    expect(chatRes).toMatchObject({ _tag: 'Failure', failure: { problem: 'no-answer' } });
  });
});

async function googleStreamSpend(first: object, last: object) {
  const fetch = asFetch(() =>
    Promise.resolve(
      sseResponse([
        JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }], usage: first }),
        JSON.stringify({
          choices: [{ delta: { content: 'there.' }, finish_reason: 'stop' }],
          usage: last,
        }),
        '[DONE]',
      ]),
    ),
  );
  const ledger = Spend.memorySpend();
  const provider = GoogleServer.googleProviderOf({
    apiKey: 'test-key',
    model: 'gemini-3.8-flash',
    fetch,
  });
  const chunks = await Effect.runPromise(
    Stream.runCollect(Spend.budgeted(provider, ledger).chat(chatRequest)),
  );
  return { chunks, spend: await Effect.runPromise(Spend.thisMonthSpend(ledger)) };
}

test('a Gemini stream with partial usage keeps the worst-case budget hold', async () => {
  const { chunks, spend } = await googleStreamSpend(
    { completion_tokens: 2 },
    { completion_tokens: 5 },
  );
  expect(chunks.join('')).toBe('Hello there.');
  expect(spend.held).toBeCloseTo(0, 12);
  expect(spend.spent).toBeCloseTo(
    Spend.holdOf(
      Spend.googleHold,
      [chatRequest.instructions, chatRequest.context, chatRequest.said],
      chatRequest.maxTokens,
    ),
    12,
  );
});

test('a Gemini stream settles the final cumulative usage once', async () => {
  const { chunks, spend } = await googleStreamSpend(
    { prompt_tokens: 100, completion_tokens: 2 },
    { prompt_tokens: 100, completion_tokens: 5 },
  );
  expect(chunks.join('')).toBe('Hello there.');
  expect(spend.held).toBeCloseTo(0, 12);
  expect(spend.spent).toBeCloseTo((100 * 1.5 + 5 * 7.5) / 1e6, 12);
});
