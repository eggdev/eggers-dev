import { expect, test } from 'bun:test';

import type Anthropic from '@anthropic-ai/sdk';
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  AuthenticationError,
  InternalServerError,
  RateLimitError,
} from '@anthropic-ai/sdk';
import * as ClaudeServer from '@repo/model/runtime/claude.server';
import type { StartStream } from '@repo/model/runtime/claude.server';
import * as ModelServer from '@repo/model/runtime/model.server';
import * as Model2 from '@repo/model/service/model';
import type { ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import * as Spend from '@repo/model/service/spend';
import { ConfigProvider, Effect, Result, Layer, Option, Schema, Stream } from 'effect';

const answer = Schema.Struct({ score: Schema.Number });
const request: ModelRequest<{ readonly score: number }> = {
  instructions: 'Rate the thing.',
  context: 'The stable part.',
  question: 'The part that changes.',
  schema: {
    type: 'object',
    properties: { score: { type: 'integer' } },
    required: ['score'],
  },
  decode: Schema.decodeUnknownOption(answer),
  maxTokens: 1000,
  effort: 'low',
};

/** A message as the API sends it, with one thinking block before the answer. */
function message(
  stop: Anthropic.Message['stop_reason'],
  text: string,
  details: Anthropic.Message['stop_details'] = null,
): Anthropic.Message {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: Model2.claudeModel,
    container: null,
    stop_reason: stop,
    stop_sequence: null,
    stop_details: details,
    content: [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'text', text, citations: null },
    ],
    usage: {
      input_tokens: 10,
      output_tokens: 20,
      cache_read_input_tokens: 600,
      cache_creation_input_tokens: 0,
      cache_creation: null,
      inference_geo: null,
      output_tokens_details: null,
      server_tool_use: null,
      service_tier: 'standard',
      speed: null,
    },
  } as Anthropic.Message;
}

const read = (value: Anthropic.Message) =>
  Effect.runPromise(Effect.result(ClaudeServer.readMessage(value, request.decode)));

test('an answer that ends its turn gives the decoded output and the token counts', async () => {
  const outcome = await read(message('end_turn', '{"score":7}'));
  expect(outcome).toMatchObject({
    _tag: 'Success',
    success: {
      output: { score: 7 },
      usage: { inputTokens: 10, cacheReadTokens: 600 },
    },
  });
});

test('a refusal and an answer cut off at its limit are failures with a plain reason, read before the text', async () => {
  const refused = await read(
    message('refusal', '{"score":7}', {
      type: 'refusal',
      category: 'cyber',
      explanation: null,
    }),
  );
  expect(refused).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'refused' },
  });
  const cut = await read(message('max_tokens', '{"sco'));
  expect(cut).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'too-long' },
  });
});

test('text that is not JSON, or not the shape asked for, is unreadable, and the failure never quotes it', async () => {
  const secret = 'Robin Vale led the night shift';
  const notJson = await read(message('end_turn', secret));
  expect(notJson).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'unreadable' },
  });
  expect(JSON.stringify(notJson)).not.toContain('Robin');
  const wrongShape = await read(message('end_turn', '{"score":"high"}'));
  expect(wrongShape).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'unreadable' },
  });
});

test('each SDK error maps to its problem, the most specific class first', () => {
  const headers = new Headers();
  expect(
    ClaudeServer.failureOf(new AuthenticationError(401, undefined, 'no', headers)).problem,
  ).toBe('key-refused');
  expect(ClaudeServer.failureOf(new RateLimitError(429, undefined, 'slow', headers)).problem).toBe(
    'busy',
  );
  expect(
    ClaudeServer.failureOf(new InternalServerError(529, undefined, 'busy', headers)).problem,
  ).toBe('busy');
  expect(
    ClaudeServer.failureOf(new InternalServerError(500, undefined, 'oops', headers)).problem,
  ).toBe('no-answer');
  expect(ClaudeServer.failureOf(new APIConnectionTimeoutError()).detail).toContain('in time');
  expect(ClaudeServer.failureOf(new APIConnectionError({ message: 'down' })).problem).toBe(
    'no-answer',
  );
  expect(ClaudeServer.failureOf(new Error('anything')).problem).toBe('no-answer');
});

test('the body puts the instructions first, the context with a cache breakpoint, the question last, and no sampling parameter', () => {
  const body = ClaudeServer.bodyOf(request);
  expect(body.model).toBe('claude-haiku-5-5');
  expect(body.output_config).toEqual({
    effort: 'low',
    format: { type: 'json_schema', schema: request.schema },
  });
  expect(body.system).toBe('Rate the thing.');
  expect(body.messages[0]?.content).toEqual([
    {
      type: 'text',
      text: 'The stable part.',
      cache_control: { type: 'ephemeral' },
    },
    { type: 'text', text: 'The part that changes.' },
  ]);
  for (const key of ['temperature', 'top_p', 'top_k', 'thinking']) {
    expect(Object.keys(body)).not.toContain(key);
  }
});

test('with no key the live model is not connected, and a call fails without reaching the API', async () => {
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const model = yield* Model2.Model;
      return {
        connected: model.connected,
        asked: yield* Effect.result(model.ask(request)),
      };
    }).pipe(
      Effect.provide(
        ModelServer.ModelLive.pipe(
          Layer.provide(
            ConfigProvider.layer(ConfigProvider.fromEnv({ env: { MODEL_PROVIDER: 'anthropic' } })),
          ),
          Layer.provide(Layer.succeed(Spend.ModelSpend)(Spend.memorySpend())),
        ),
      ),
    ),
  );
  expect(outcome.connected).toBe(false);
  expect(outcome.asked).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'not-connected' },
  });
  expect(Option.isNone(request.decode('nothing'))).toBe(true);
});

const talk: ModelChatRequest = {
  instructions: 'Answer as the person.',
  context: 'The stable part.',
  turns: [
    { said: 'First question', answer: 'First answer' },
    { said: 'Second question', answer: 'Second answer' },
  ],
  said: 'Newest question',
  maxTokens: 800,
  effort: 'low',
};

test('a talk keeps the cached prefix of a structured request, then alternates the turns and ends on the newest message', () => {
  const body = ClaudeServer.chatBodyOf(talk);
  expect(body.model).toBe('claude-haiku-5-5');
  expect(body.output_config).toEqual({ effort: 'low' });
  expect(body.system).toBe('Answer as the person.');
  expect(body.messages).toEqual([
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: 'The stable part.',
          cache_control: { type: 'ephemeral' },
        },
        { type: 'text', text: 'First question' },
      ],
    },
    { role: 'assistant', content: 'First answer' },
    { role: 'user', content: 'Second question' },
    { role: 'assistant', content: 'Second answer' },
    { role: 'user', content: 'Newest question' },
  ]);
  for (const key of ['temperature', 'top_p', 'top_k', 'thinking', 'stream']) {
    expect(Object.keys(body)).not.toContain(key);
  }
});

test('a talk with no earlier turn sends the context and the newest message in one user message', () => {
  const body = ClaudeServer.chatBodyOf({ ...talk, turns: [] });
  expect(body.messages).toEqual([
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: 'The stable part.',
          cache_control: { type: 'ephemeral' },
        },
        { type: 'text', text: 'Newest question' },
      ],
    },
  ]);
});

test('with no key a talk fails as not connected and streams nothing', async () => {
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const model = yield* Model2.Model;
      return yield* Effect.result(Stream.runCollect(model.chat(talk)));
    }).pipe(
      Effect.provide(
        ModelServer.ModelLive.pipe(
          Layer.provide(
            ConfigProvider.layer(ConfigProvider.fromEnv({ env: { MODEL_PROVIDER: 'anthropic' } })),
          ),
          Layer.provide(Layer.succeed(Spend.ModelSpend)(Spend.memorySpend())),
        ),
      ),
    ),
  );
  expect(outcome).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'not-connected' },
  });
});

test('the stop reason of a streamed message decides as it does for a whole one', () => {
  expect(ClaudeServer.stopProblem(message('end_turn', 'Hello'))).toBeUndefined();
  expect(ClaudeServer.stopProblem(message('max_tokens', 'Hel'))?.problem).toBe('too-long');
  expect(ClaudeServer.stopProblem(message('pause_turn', ''))?.problem).toBe('unreadable');
});

const events: Anthropic.MessageStreamEvent[] = [
  {
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'thinking_delta', thinking: 'hidden' },
  },
  {
    type: 'content_block_delta',
    index: 1,
    delta: { type: 'text_delta', text: 'I led ' },
  },
  {
    type: 'content_block_delta',
    index: 1,
    delta: { type: 'text_delta', text: 'the move.' },
  },
];

/** A stream that sends a thinking piece, two text pieces, then the message with `stop`. */
function streamOf(
  stop: Anthropic.Message['stop_reason'],
  text = 'I led the move.',
  sent = events,
): StartStream {
  return () => ({
    async *[Symbol.asyncIterator]() {
      for (const event of sent) {
        yield await Promise.resolve(event);
      }
    },
    finalMessage: () => Promise.resolve(message(stop, text)),
  });
}

/** A charge that keeps each cost, so a test reads what a call charged. */
function costs() {
  const recorded: number[] = [];
  return {
    recorded,
    charge: (usd: number) =>
      Effect.sync(() => {
        recorded.push(usd);
      }),
  };
}

/** The cost of `message`: 10 input, 600 cache read and 20 output tokens at the long-prompt prices. */
const messageCost = (10 * 0.5 + 600 * 0.05 + 20 * 2.5) / 1_000_000;

/** An SDK call that answers `message` with this stop and text. */
const answering = (stop: Anthropic.Message['stop_reason'], text: string) => () =>
  Promise.resolve(message(stop, text));

test('a structured request charges the cost of its answer, an answer that fails its check too', async () => {
  const { recorded, charge } = costs();
  const whole = await Effect.runPromise(
    Effect.result(ClaudeServer.askWith(answering('end_turn', '{"score":3}'), request, charge)),
  );
  expect(whole).toMatchObject({ _tag: 'Success', success: { output: { score: 3 } } });
  const cut = await Effect.runPromise(
    Effect.result(ClaudeServer.askWith(answering('max_tokens', '{"sco'), request, charge)),
  );
  expect(cut).toMatchObject({ _tag: 'Failure', failure: { problem: 'too-long' } });
  expect(recorded).toHaveLength(2);
  expect(recorded[0]).toBeCloseTo(messageCost, 12);
});

test('a live talk streams only the text pieces, and a stop at the limit fails it after the text', async () => {
  const { recorded, charge } = costs();
  const whole = await Effect.runPromise(
    Effect.result(Stream.runCollect(ClaudeServer.chatWith(streamOf('end_turn'), talk, charge))),
  );
  expect(recorded[0]).toBeCloseTo(messageCost, 12);
  expect(whole).toMatchObject({ _tag: 'Success' });
  expect(Result.isSuccess(whole) ? [...whole.success] : []).toEqual(['I led ', 'the move.']);
  const cut = await Effect.runPromise(
    Effect.result(Stream.runCollect(ClaudeServer.chatWith(streamOf('max_tokens'), talk, charge))),
  );
  expect(cut).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'too-long' },
  });
});

test('a talk ended after its message started charges nothing, so its hold stays; the SDK retries nothing', async () => {
  const { recorded, charge } = costs();
  const started: Anthropic.MessageStreamEvent = {
    type: 'message_start',
    message: message(null, ''),
  };
  const open: StartStream = () => ({
    async *[Symbol.asyncIterator]() {
      yield await Promise.resolve(started);
      yield await Promise.resolve(events[1] as Anthropic.MessageStreamEvent);
      await new Promise(() => {});
    },
    finalMessage: () => new Promise(() => {}),
  });
  const first = await Effect.runPromise(
    Stream.runCollect(ClaudeServer.chatWith(open, talk, charge).pipe(Stream.take(1))),
  );
  expect([...first]).toEqual(['I led ']);
  expect(recorded).toEqual([]);
  expect(ClaudeServer.clientOptions.maxRetries).toBe(0);
});

test('a message with no text but blanks is no answer, streamed or whole', async () => {
  const blank = streamOf('end_turn', '  \n', [
    { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: '  \n' } },
  ]);
  const { charge } = costs();
  expect(
    await Effect.runPromise(
      Effect.result(Stream.runCollect(ClaudeServer.chatWith(blank, talk, charge))),
    ),
  ).toMatchObject({ _tag: 'Failure', failure: { problem: 'unreadable' } });
  expect(
    await Effect.runPromise(
      Effect.result(ClaudeServer.askWith(answering('end_turn', '   '), request, charge)),
    ),
  ).toMatchObject({ _tag: 'Failure', failure: { problem: 'unreadable' } });
});

test('a message whose usage lacks its output count charges nothing, so its hold stays', async () => {
  const { recorded, charge } = costs();
  const partial = message('end_turn', '{"score":3}');
  const broken = { ...partial, usage: { ...partial.usage, output_tokens: undefined as never } };
  await Effect.runPromise(ClaudeServer.askWith(() => Promise.resolve(broken), request, charge));
  expect(recorded).toEqual([]);
});
