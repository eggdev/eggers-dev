import { describe, expect, test } from 'bun:test';

import * as OpenAiServer from '@repo/model/runtime/openai.server';
import * as ModelService from '@repo/model/service/model';
import type { ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import * as Spend from '@repo/model/service/spend';
import { ConfigProvider, Duration, Effect, Fiber, Schema, Stream } from 'effect';
import { TestClock } from 'effect/testing';

const request: ModelRequest<{ readonly ok: boolean }> = {
  instructions: 'Answer JSON.',
  context: 'Public context.',
  question: 'Check.',
  schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
  decode: Schema.decodeUnknownOption(Schema.Struct({ ok: Schema.Boolean })),
  maxTokens: 256,
  effort: 'medium',
};

const chatRequest: ModelChatRequest = {
  instructions: 'Answer as Brendan.',
  context: 'Public context.',
  turns: [{ said: 'First?', answer: 'First answer.' }],
  said: 'Follow up?',
  maxTokens: 512,
  effort: 'high',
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

const readOptions = (env: globalThis.Record<string, string>) =>
  Effect.runPromise(
    OpenAiServer.readOpenAiOptions.pipe(
      Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env }))),
    ),
  );

describe('OpenAI-compatible options and connection', () => {
  test('reads and normalizes OPENAI_BASE_URL, defaults model, and reads optional credentials', async () => {
    expect(
      await readOptions({
        OPENAI_BASE_URL: 'https://llm.eggers.dev/v1///',
        OPENAI_API_KEY: 'secret-token',
        OPENAI_CF_ACCESS_CLIENT_ID: 'cf-id',
        OPENAI_CF_ACCESS_CLIENT_SECRET: 'cf-secret',
      }),
    ).toEqual({
      baseUrl: 'https://llm.eggers.dev/v1/chat/completions',
      model: ModelService.openaiModel,
      apiKey: 'secret-token',
      cfAccessClientId: 'cf-id',
      cfAccessClientSecret: 'cf-secret',
    });

    expect(
      await readOptions({
        OPENAI_BASE_URL: 'http://127.0.0.1:8092/v1/chat/completions/',
        OPENAI_MODEL: 'custom-local-model',
      }),
    ).toEqual({
      baseUrl: 'http://127.0.0.1:8092/v1/chat/completions',
      model: 'custom-local-model',
    });
  });

  test('disconnects when OPENAI_BASE_URL is missing, blank, malformed, or non-HTTP(S)', async () => {
    for (const env of [
      {},
      { OPENAI_BASE_URL: '   ' },
      { OPENAI_BASE_URL: 'not a url' },
      { OPENAI_BASE_URL: 'ftp://llm.eggers.dev/v1' },
      { OPENAI_BASE_URL: 'file:///tmp/model' },
    ] as ReadonlyArray<globalThis.Record<string, string>>) {
      expect(await readOptions(env)).toBeNull();
    }

    for (const options of [
      null,
      { baseUrl: '', model: ModelService.openaiModel },
      { baseUrl: 'ftp://llm.eggers.dev/v1', model: ModelService.openaiModel },
    ]) {
      const provider = OpenAiServer.openAiProviderOf(options);
      expect(provider.connected).toBe(false);
      expect(provider.hold).toEqual(Spend.openaiHold);
      expect(await Effect.runPromise(Effect.result(provider.ask(request, noCharge)))).toMatchObject(
        {
          _tag: 'Failure',
          failure: { problem: 'not-connected' },
        },
      );
      expect(
        await Effect.runPromise(
          Effect.result(Stream.runCollect(provider.chat(chatRequest, noCharge))),
        ),
      ).toMatchObject({
        _tag: 'Failure',
        failure: { problem: 'not-connected' },
      });
    }
  });
});

describe('OpenAI-compatible askWith and chatWith', () => {
  test('ask sends Bearer + CF-Access headers, reasoning_effort, json_schema, and settles $0 spend', async () => {
    let seenUrl = '';
    let seenHeaders: globalThis.Record<string, string> = {};
    let seenBody: unknown;
    const charged: number[] = [];

    const mockFetch = asFetch((input, init) => {
      seenUrl = String(input);
      seenHeaders = (init?.headers ?? {}) as globalThis.Record<string, string>;
      seenBody = JSON.parse(String(init?.body ?? '{}'));
      return Promise.resolve(
        Response.json({
          choices: [
            {
              message: { reasoning: 'internal thoughts', content: '{"ok":true}' },
              finish_reason: 'stop',
            },
          ],
          usage: {
            prompt_tokens: 1200,
            completion_tokens: 80,
            prompt_tokens_details: { cached_tokens: 400 },
          },
        }),
      );
    });

    const result = await Effect.runPromise(
      OpenAiServer.askWith(
        {
          baseUrl: 'https://llm.eggers.dev/v1',
          model: ModelService.openaiModel,
          apiKey: 'spark-key',
          cfAccessClientId: 'access-id.access',
          cfAccessClientSecret: 'access-secret',
          fetch: mockFetch,
        },
        request,
        (usd) =>
          Effect.sync(() => {
            charged.push(usd);
          }),
      ),
    );

    expect(seenUrl).toBe('https://llm.eggers.dev/v1/chat/completions');
    expect(seenHeaders).toEqual({
      'content-type': 'application/json',
      'user-agent': 'eggers-dev-api/1.0',
      authorization: 'Bearer spark-key',
      'CF-Access-Client-Id': 'access-id.access',
      'CF-Access-Client-Secret': 'access-secret',
    });
    expect(seenBody).toEqual({
      model: 'muse-glimmer-1.5-30b',
      messages: [
        { role: 'system', content: 'Answer JSON.' },
        { role: 'user', content: 'Public context.\n\nCheck.' },
      ],
      max_tokens: 256,
      reasoning_effort: 'medium',
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'answer',
          strict: true,
          schema: request.schema,
        },
      },
    });
    expect(result).toEqual({
      output: { ok: true },
      usage: {
        inputTokens: 800,
        outputTokens: 80,
        cacheReadTokens: 400,
        cacheWriteTokens: 0,
      },
    });
    expect(charged).toEqual([0]);
  });

  test('omits optional auth and partial CF-Access headers when not configured', async () => {
    let seenHeaders: globalThis.Record<string, string> = {};
    const mockFetch = asFetch((_input, init) => {
      seenHeaders = (init?.headers ?? {}) as globalThis.Record<string, string>;
      return Promise.resolve(
        Response.json({
          choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
        }),
      );
    });

    const result = await Effect.runPromise(
      OpenAiServer.askWith(
        {
          baseUrl: 'http://127.0.0.1:8092/v1',
          model: ModelService.openaiModel,
          cfAccessClientId: 'only-id-no-secret',
          fetch: mockFetch,
        },
        request,
        noCharge,
      ),
    );

    expect(seenHeaders).toEqual({
      'content-type': 'application/json',
      'user-agent': 'eggers-dev-api/1.0',
    });
    expect(result.output).toEqual({ ok: true });
  });

  test('unwraps markdown json code fences returned by reasoning models', async () => {
    const mockFetch = asFetch(() =>
      Promise.resolve(
        Response.json({
          choices: [
            {
              message: { reasoning: 'done', content: '```json\n{"ok": true}\n```' },
              finish_reason: 'stop',
            },
          ],
        }),
      ),
    );
    const result = await Effect.runPromise(
      OpenAiServer.askWith(
        {
          baseUrl: 'http://127.0.0.1:8092/v1',
          model: ModelService.openaiModel,
          fetch: mockFetch,
        },
        request,
        noCharge,
      ),
    );
    expect(result.output).toEqual({ ok: true });
  });

  test('chat streams SSE delta.content chunks, ignores reasoning deltas, and settles $0 spend', async () => {
    let seenHeaders: globalThis.Record<string, string> = {};
    let seenBody: unknown;
    const charged: number[] = [];

    const mockFetch = asFetch((_input, init) => {
      seenHeaders = (init?.headers ?? {}) as globalThis.Record<string, string>;
      seenBody = JSON.parse(String(init?.body ?? '{}'));
      return Promise.resolve(
        sseResponse([
          JSON.stringify({
            choices: [{ delta: { reasoning: 'let me think' }, finish_reason: null }],
          }),
          JSON.stringify({
            choices: [{ delta: { content: 'Hello ' }, finish_reason: null }],
          }),
          JSON.stringify({
            choices: [{ delta: { content: 'Spark.' }, finish_reason: 'stop' }],
          }),
          JSON.stringify({
            choices: [],
            usage: { prompt_tokens: 150, completion_tokens: 12 },
          }),
          '[DONE]',
        ]),
      );
    });

    const chunks = await Effect.runPromise(
      Stream.runCollect(
        OpenAiServer.chatWith(
          {
            baseUrl: 'https://llm.eggers.dev/v1/',
            model: ModelService.openaiModel,
            apiKey: 'spark-key',
            cfAccessClientId: 'access-id.access',
            cfAccessClientSecret: 'access-secret',
            fetch: mockFetch,
          },
          chatRequest,
          (usd) =>
            Effect.sync(() => {
              charged.push(usd);
            }),
        ),
      ),
    );

    expect(seenHeaders).toEqual({
      'content-type': 'application/json',
      'user-agent': 'eggers-dev-api/1.0',
      accept: 'text/event-stream',
      authorization: 'Bearer spark-key',
      'CF-Access-Client-Id': 'access-id.access',
      'CF-Access-Client-Secret': 'access-secret',
    });
    expect(seenBody).toEqual({
      model: 'muse-glimmer-1.5-30b',
      messages: [
        { role: 'system', content: 'Answer as Brendan.' },
        { role: 'user', content: 'Public context.\n\nFirst?' },
        { role: 'assistant', content: 'First answer.' },
        { role: 'user', content: 'Follow up?' },
      ],
      max_tokens: 512,
      reasoning_effort: 'high',
      stream: true,
      stream_options: { include_usage: true },
    });
    expect(chunks.join('')).toBe('Hello Spark.');
    expect(charged).toEqual([0]);
  });

  test('chat open-stream timeout aborts a hung upstream after 20s and fails with no-answer', async () => {
    let seenSignal: AbortSignal | undefined;
    const hungFetch = asFetch((_input, init) => {
      seenSignal = init?.signal ?? undefined;
      return new Promise(() => {
        /* never resolves */
      });
    });

    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(
          Effect.result(
            Stream.runCollect(
              OpenAiServer.chatWith(
                {
                  baseUrl: 'https://llm.eggers.dev/v1',
                  model: ModelService.openaiModel,
                  fetch: hungFetch,
                },
                chatRequest,
                noCharge,
              ),
            ),
          ),
        );
        yield* TestClock.adjust(Duration.seconds(20));
        return yield* Fiber.join(fiber);
      }).pipe(Effect.provide(TestClock.layer())),
    );

    expect(outcome).toMatchObject({ _tag: 'Failure', failure: { problem: 'no-answer' } });
    expect(seenSignal?.aborted).toBe(true);
  });

  test('maps HTTP statuses and network/unreadable failures to ModelProblem', async () => {
    expect(OpenAiServer.failureOfStatus(401).problem).toBe('key-refused');
    expect(OpenAiServer.failureOfStatus(402).problem).toBe('key-refused');
    expect(OpenAiServer.failureOfStatus(403).problem).toBe('key-refused');
    expect(OpenAiServer.failureOfStatus(429).problem).toBe('busy');
    expect(OpenAiServer.failureOfStatus(503).problem).toBe('busy');
    expect(OpenAiServer.failureOfStatus(529).problem).toBe('busy');
    expect(OpenAiServer.failureOfStatus(413).problem).toBe('too-long');
    expect(OpenAiServer.failureOfStatus(400).problem).toBe('rejected');
    expect(OpenAiServer.failureOfStatus(404).problem).toBe('rejected');
    expect(OpenAiServer.failureOfStatus(500).problem).toBe('no-answer');
    expect(OpenAiServer.failureOfStatus(502).problem).toBe('no-answer');
    expect(OpenAiServer.failureOfStatus(504).problem).toBe('no-answer');

    const networkErrorFetch = asFetch(() => Promise.reject(new Error('ECONNREFUSED')));
    expect(
      await Effect.runPromise(
        Effect.result(
          OpenAiServer.askWith(
            {
              baseUrl: 'https://llm.eggers.dev/v1',
              model: ModelService.openaiModel,
              fetch: networkErrorFetch,
            },
            request,
            noCharge,
          ),
        ),
      ),
    ).toMatchObject({ _tag: 'Failure', failure: { problem: 'no-answer' } });

    const htmlFetch = asFetch(() =>
      Promise.resolve(
        new Response('<html>Access login</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
      ),
    );
    expect(
      await Effect.runPromise(
        Effect.result(
          OpenAiServer.askWith(
            {
              baseUrl: 'https://llm.eggers.dev/v1',
              model: ModelService.openaiModel,
              fetch: htmlFetch,
            },
            request,
            noCharge,
          ),
        ),
      ),
    ).toMatchObject({ _tag: 'Failure', failure: { problem: 'unreadable' } });
  });
});
