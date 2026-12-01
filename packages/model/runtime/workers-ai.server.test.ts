import { expect, test } from 'bun:test';

import { ModelLive } from '@repo/model/runtime/model.server';
import { askWith, chatWith, failureOf } from '@repo/model/runtime/workers-ai.server';
import { AiBinding } from '@repo/model/service/ai-binding';
import type { WorkersAi, WorkersAiOptions } from '@repo/model/service/ai-binding';
import { Model, workersAiModel } from '@repo/model/service/model';
import type { ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import { ConfigProvider, Effect, Layer, Schema, Stream } from 'effect';

const request: ModelRequest<{ readonly score: number }> = {
  instructions: 'Rate the thing.',
  context: 'The stable part.',
  question: 'The part that changes.',
  schema: { type: 'object', properties: { score: { type: 'integer' } }, required: ['score'] },
  decode: Schema.decodeUnknownOption(Schema.Struct({ score: Schema.Number })),
  maxTokens: 1000,
  effort: 'low',
};

const talk: ModelChatRequest = {
  instructions: 'Answer as the person.',
  context: 'The stable part.',
  turns: [{ said: 'First question', answer: 'First answer' }],
  said: 'Newest question',
  maxTokens: 800,
  effort: 'low',
};

type Call = { readonly inputs: unknown; readonly options: WorkersAiOptions | undefined };

/** A fake `AI` binding: each call records itself and takes `answer`, or fails with `error`. */
function fakeAi(answer: unknown, error?: string) {
  const calls: Array<Call> = [];
  const ai: WorkersAi = {
    run: (model, inputs, options) => {
      expect(model).toBe(workersAiModel);
      calls.push({ inputs, options });
      return error === undefined ? Promise.resolve(answer) : Promise.reject(new Error(error));
    },
  };
  return { ai, calls };
}

/** A stream of Server-Sent Events that sends `chunks`, then ends, or stays open. It records a cancel. */
function sse(chunks: ReadonlyArray<string>, open = false) {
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

const event = (data: Record<string, unknown>) => `data: ${JSON.stringify(data)}\n\n`;
const ask = (ai: WorkersAi, gateway?: string) =>
  Effect.runPromise(Effect.result(askWith(ai, gateway, request)));
const collect = (ai: WorkersAi, gateway?: string) =>
  Effect.runPromise(Effect.result(Stream.runCollect(chatWith(ai, gateway, talk))));
const failure = (problem: string) => ({ _tag: 'Failure', failure: { problem } });

test('a structured request sends the instructions, then the context and the question, in JSON mode', async () => {
  const { ai, calls } = fakeAi({
    response: '{"score":7}',
    usage: { prompt_tokens: 50, completion_tokens: 6 },
  });
  expect(await ask(ai)).toMatchObject({
    _tag: 'Success',
    success: { output: { score: 7 }, usage: { inputTokens: 50, outputTokens: 6 } },
  });
  expect(workersAiModel).toBe('@cf/meta/llama-4-scout-17b-16e-instruct');
  expect(calls[0]?.inputs).toEqual({
    messages: [
      { role: 'system', content: 'Rate the thing.' },
      { role: 'user', content: 'The stable part.\n\nThe part that changes.' },
    ],
    max_tokens: 1000,
    response_format: { type: 'json_schema', json_schema: request.schema },
  });
  expect(calls[0]?.options?.gateway).toBeUndefined();
  // An answer that JSON mode gives parsed already decodes too.
  expect(await ask(fakeAi({ response: { score: 4 } }).ai)).toMatchObject({
    success: { output: { score: 4 } },
  });
});

test('a cut-off answer is too long, and a bad answer is unreadable and never quoted', async () => {
  const cut = fakeAi({ response: '{"sco', usage: { completion_tokens: 1000 } });
  expect(await ask(cut.ai)).toMatchObject(failure('too-long'));
  expect(await ask(fakeAi({ response: '{"sco', finish_reason: 'length' }).ai)).toMatchObject(
    failure('too-long'),
  );
  const notJson = await ask(fakeAi({ response: 'Robin Vale led the night shift' }).ai);
  expect(notJson).toMatchObject(failure('unreadable'));
  expect(JSON.stringify(notJson)).not.toContain('Robin');
  expect(await ask(fakeAi({ response: '{"score":"high"}' }).ai)).toMatchObject(
    failure('unreadable'),
  );
  expect(await ask(fakeAi({}).ai)).toMatchObject(failure('unreadable'));
  expect(await ask(fakeAi(null, "5024: JSON Mode couldn't be met").ai)).toMatchObject(
    failure('unreadable'),
  );
});

test('each Workers AI error maps to its problem, and the detail holds the code, never the message', () => {
  const neurons = failureOf(new Error('3036: You used up your 10,000 daily neurons, Robin.'));
  expect(neurons).toMatchObject({ problem: 'busy', detail: 'Workers AI answered with code 3036.' });
  for (const [message, problem] of [
    ['3040: Capacity temporarily exceeded', 'busy'],
    ['AiGatewayError: 2003: Rate limited', 'busy'],
    ['3006: Request is too large', 'too-long'],
    ['5007: No such model', 'rejected'],
    ['3023: Account blocked', 'key-refused'],
    ['3007: Timeout', 'no-answer'],
    ['The operation was aborted', 'no-answer'],
  ]) {
    expect(failureOf(new Error(message)).problem).toBe(problem as never);
  }
});

test('a talk streams the text of its events, across chunk boundaries, up to [DONE], through the gateway', async () => {
  const piece = event({ response: 'the move.' });
  const body = [
    event({ response: 'I led ' }),
    piece.slice(0, 12),
    piece.slice(12),
    event({ response: '', usage: { prompt_tokens: 40, completion_tokens: 4 } }),
    'data: [DONE]\n\n',
    event({ response: 'after the end' }),
  ];
  const { ai, calls } = fakeAi(sse(body).stream);
  const outcome = await collect(ai, 'eggers-dev');
  expect(calls[0]?.options?.gateway).toEqual({ id: 'eggers-dev' });
  expect(outcome._tag === 'Success' ? [...outcome.success] : outcome).toEqual([
    'I led ',
    'the move.',
  ]);
  expect(calls[0]?.inputs).toEqual({
    messages: [
      { role: 'system', content: 'Answer as the person.' },
      { role: 'user', content: 'The stable part.\n\nFirst question' },
      { role: 'assistant', content: 'First answer' },
      { role: 'user', content: 'Newest question' },
    ],
    max_tokens: 800,
    stream: true,
  });
});

test('a token that Workers AI sends as a JSON number streams as text', async () => {
  const body = [
    event({ response: 'I used it on ' }),
    event({ response: 3 }),
    event({ response: ' projects, and ' }),
    event({ response: 0.5 }),
    event({ response: ' of them in 2026.' }),
    'data: [DONE]\n\n',
  ];
  const outcome = await collect(fakeAi(sse(body).stream).ai);
  expect(outcome._tag === 'Success' ? [...outcome.success].join('') : outcome).toBe(
    'I used it on 3 projects, and 0.5 of them in 2026.',
  );
});

test('a talk cut off at its limit, refused, or answered with no stream or a broken event fails', async () => {
  const atLimit = [event({ response: 'I led' }), event({ usage: { completion_tokens: 800 } })];
  expect(await collect(fakeAi(sse(atLimit).stream).ai)).toMatchObject(failure('too-long'));
  const named = [event({ response: 'I led', finish_reason: 'length' }), 'data: [DONE]\n\n'];
  expect(await collect(fakeAi(sse(named).stream).ai)).toMatchObject(failure('too-long'));
  expect(await collect(fakeAi(null, '3036: neurons used up').ai)).toMatchObject(failure('busy'));
  expect(await collect(fakeAi({ response: 'whole' }).ai)).toMatchObject(failure('unreadable'));
  const broken = await collect(fakeAi(sse(['data: {"response": "Robin\n\n']).stream).ai);
  expect(broken).toMatchObject(failure('unreadable'));
  expect(JSON.stringify(broken)).not.toContain('Robin');
});

test('ending a talk early cancels the stream and aborts the request', async () => {
  const { stream, state } = sse([event({ response: 'I led ' })], true);
  const { ai, calls } = fakeAi(stream);
  const first = await Effect.runPromise(
    Stream.runCollect(chatWith(ai, undefined, talk).pipe(Stream.take(1))),
  );
  expect([...first]).toEqual(['I led ']);
  expect(state.cancelled).toBe(true);
  expect(calls[0]?.options?.signal?.aborted).toBe(true);
});

/** Whether `ModelLive` is connected with these settings and this binding, and what an ask gives. */
const live = (env: Record<string, string>, ai: WorkersAi | null) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const model = yield* Model;
      return { connected: model.connected, asked: yield* Effect.result(model.ask(request)) };
    }).pipe(
      Effect.provide(
        ModelLive.pipe(
          Layer.provide(Layer.succeed(AiBinding)(ai)),
          Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env }))),
        ),
      ),
    ),
  );

test('Workers AI is the default provider with its gateway, and with no binding, off, or no Claude key nothing is called', async () => {
  const { ai, calls } = fakeAi({ response: '{"score":2}' });
  expect(await live({ AI_GATEWAY_ID: 'eggers-dev' }, ai)).toMatchObject({
    connected: true,
    asked: { _tag: 'Success', success: { output: { score: 2 } } },
  });
  expect(calls[0]?.options?.gateway).toEqual({ id: 'eggers-dev' });
  await live({ MODEL_PROVIDER: 'workers-ai', AI_GATEWAY_ID: ' ' }, ai);
  expect(calls[1]?.options?.gateway).toBeUndefined();
  for (const [env, binding] of [
    [{}, null],
    [{ MODEL_PROVIDER: 'off' }, ai],
    [{ MODEL_PROVIDER: 'anthropic' }, ai],
  ] as const) {
    expect(await live(env, binding)).toMatchObject({
      connected: false,
      asked: failure('not-connected'),
    });
  }
  expect(calls).toHaveLength(2);
});
