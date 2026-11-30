import { expect, test } from 'bun:test';

import type Anthropic from '@anthropic-ai/sdk';
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  AuthenticationError,
  InternalServerError,
  RateLimitError,
} from '@anthropic-ai/sdk';
import { ModelLive, bodyOf, failureOf, readMessage } from '@repo/model/runtime/claude.server';
import { Model, modelId } from '@repo/model/service/model';
import type { ModelRequest } from '@repo/model/service/model';
import { ConfigProvider, Effect, Layer, Option, Schema } from 'effect';

const answer = Schema.Struct({ score: Schema.Number });
const request: ModelRequest<{ readonly score: number }> = {
  instructions: 'Rate the thing.',
  context: 'The stable part.',
  question: 'The part that changes.',
  schema: { type: 'object', properties: { score: { type: 'integer' } }, required: ['score'] },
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
    model: modelId,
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
  Effect.runPromise(Effect.result(readMessage(value, request.decode)));

test('an answer that ends its turn gives the decoded output and the token counts', async () => {
  const outcome = await read(message('end_turn', '{"score":7}'));
  expect(outcome).toMatchObject({
    _tag: 'Success',
    success: { output: { score: 7 }, usage: { inputTokens: 10, cacheReadTokens: 600 } },
  });
});

test('a refusal and an answer cut off at its limit are failures with a plain reason, read before the text', async () => {
  const refused = await read(
    message('refusal', '{"score":7}', { type: 'refusal', category: 'cyber', explanation: null }),
  );
  expect(refused).toMatchObject({ _tag: 'Failure', failure: { problem: 'refused' } });
  const cut = await read(message('max_tokens', '{"sco'));
  expect(cut).toMatchObject({ _tag: 'Failure', failure: { problem: 'too-long' } });
});

test('text that is not JSON, or not the shape asked for, is unreadable, and the failure never quotes it', async () => {
  const secret = 'Robin Vale led the night shift';
  const notJson = await read(message('end_turn', secret));
  expect(notJson).toMatchObject({ _tag: 'Failure', failure: { problem: 'unreadable' } });
  expect(JSON.stringify(notJson)).not.toContain('Robin');
  const wrongShape = await read(message('end_turn', '{"score":"high"}'));
  expect(wrongShape).toMatchObject({ _tag: 'Failure', failure: { problem: 'unreadable' } });
});

test('each SDK error maps to its problem, the most specific class first', () => {
  const headers = new Headers();
  expect(failureOf(new AuthenticationError(401, undefined, 'no', headers)).problem).toBe(
    'key-refused',
  );
  expect(failureOf(new RateLimitError(429, undefined, 'slow', headers)).problem).toBe('busy');
  expect(failureOf(new InternalServerError(529, undefined, 'busy', headers)).problem).toBe('busy');
  expect(failureOf(new InternalServerError(500, undefined, 'oops', headers)).problem).toBe(
    'no-answer',
  );
  expect(failureOf(new APIConnectionTimeoutError()).detail).toContain('in time');
  expect(failureOf(new APIConnectionError({ message: 'down' })).problem).toBe('no-answer');
  expect(failureOf(new Error('anything')).problem).toBe('no-answer');
});

test('the body puts the instructions first, the context with a cache breakpoint, the question last, and no sampling parameter', () => {
  const body = bodyOf(request);
  expect(body.model).toBe('claude-haiku-5-5');
  expect(body.output_config).toEqual({
    effort: 'low',
    format: { type: 'json_schema', schema: request.schema },
  });
  expect(body.system).toBe('Rate the thing.');
  expect(body.messages[0]?.content).toEqual([
    { type: 'text', text: 'The stable part.', cache_control: { type: 'ephemeral' } },
    { type: 'text', text: 'The part that changes.' },
  ]);
  for (const key of ['temperature', 'top_p', 'top_k', 'thinking']) {
    expect(Object.keys(body)).not.toContain(key);
  }
});

test('with no key the live model is not connected, and a call fails without reaching the API', async () => {
  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const model = yield* Model;
      return { connected: model.connected, asked: yield* Effect.result(model.ask(request)) };
    }).pipe(
      Effect.provide(
        ModelLive.pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} })))),
      ),
    ),
  );
  expect(outcome.connected).toBe(false);
  expect(outcome.asked).toMatchObject({ _tag: 'Failure', failure: { problem: 'not-connected' } });
  expect(Option.isNone(request.decode('nothing'))).toBe(true);
});
