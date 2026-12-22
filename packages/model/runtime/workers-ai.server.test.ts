import { beforeEach, expect, test } from 'bun:test';

import * as Budget from '@repo/model/contract/budget';
import * as ModelServer from '@repo/model/runtime/model.server';
import * as WorkersAiServer from '@repo/model/runtime/workers-ai.server';
import { AiBinding } from '@repo/model/service/ai-binding';
import type { WorkersAi } from '@repo/model/service/ai-binding';
import * as Model2 from '@repo/model/service/model';
import type { ModelChatRequest, ModelRequest } from '@repo/model/service/model';
import * as Spend from '@repo/model/service/spend';
import * as WorkersAi2 from '@repo/model/testing/workers-ai';
import { ConfigProvider, Effect, Result, Layer, Schema, Stream } from 'effect';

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

/** The costs that the calls of a test charged, in order. */
let recorded: number[] = [];
const charge = (usd: number) =>
  Effect.sync(() => {
    recorded.push(usd);
  });
beforeEach(() => {
  recorded = [];
});

const ask = (ai: WorkersAi, gateway?: string, asked = request) =>
  Effect.runPromise(Effect.result(WorkersAiServer.askWith(ai, gateway, asked, charge)));
const collect = (ai: WorkersAi, gateway?: string) =>
  Effect.runPromise(
    Effect.result(Stream.runCollect(WorkersAiServer.chatWith(ai, gateway, talk, charge))),
  );
const failure = (problem: string) => ({ _tag: 'Failure', failure: { problem } });

test('a structured request sends the instructions, then the context and the question, in JSON mode', async () => {
  const { ai, calls } = WorkersAi2.fakeAi(
    WorkersAi2.completion('{ "score": 7 }', 'stop', {
      prompt_tokens: 2840,
      completion_tokens: 99,
      prompt_tokens_details: { cached_tokens: 2752 },
    }),
  );
  expect(await ask(ai)).toMatchObject({
    _tag: 'Success',
    success: {
      output: { score: 7 },
      usage: {
        inputTokens: 88,
        outputTokens: 99,
        cacheReadTokens: 2752,
        cacheWriteTokens: 0,
      },
    },
  });
  expect(Model2.workersAiModel).toBe('@cf/deepseek-ai/deepseek-v4.1-flash-1017');
  expect(calls[0]?.model).toBe(Model2.workersAiModel);
  expect(calls[0]?.inputs).toEqual({
    messages: [
      { role: 'system', content: 'Rate the thing.' },
      { role: 'user', content: 'The stable part.\n\nThe part that changes.' },
    ],
    max_completion_tokens: 1000,
    reasoning_effort: 'low',
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'answer', strict: true, schema: request.schema },
    },
  });
  expect(calls[0]?.options?.gateway).toBeUndefined();
});

test('each effort maps to a reasoning effort the model takes', async () => {
  const { ai, calls } = WorkersAi2.fakeAi(WorkersAi2.completion('{"score":1}'));
  await ask(ai, undefined, { ...request, effort: 'medium' });
  await ask(ai, undefined, { ...request, effort: 'high' });
  expect(
    calls.map((call) => (call.inputs as { reasoning_effort: string }).reasoning_effort),
  ).toEqual(['high', 'max']);
});

test('a cut-off or filtered answer fails, and a bad answer is unreadable and never quoted', async () => {
  const atLimit = WorkersAi2.completion('{"sco', 'stop', { completion_tokens: 1000 });
  expect(await ask(WorkersAi2.fakeAi(atLimit).ai)).toMatchObject(failure('too-long'));
  // Thinking that uses up the limit leaves no answer: the model says `length`.
  expect(await ask(WorkersAi2.fakeAi(WorkersAi2.completion(null, 'length')).ai)).toMatchObject(
    failure('too-long'),
  );
  expect(
    await ask(WorkersAi2.fakeAi(WorkersAi2.completion('', 'content_filter')).ai),
  ).toMatchObject(failure('refused'));
  const notJson = await ask(
    WorkersAi2.fakeAi(WorkersAi2.completion('Robin Vale led the night shift')).ai,
  );
  expect(notJson).toMatchObject(failure('unreadable'));
  expect(JSON.stringify(notJson)).not.toContain('Robin');
  expect(await ask(WorkersAi2.fakeAi(WorkersAi2.completion('{"score":"high"}')).ai)).toMatchObject(
    failure('unreadable'),
  );
  // Reasoning with no content is no answer, and the reasoning is never read as one.
  const onlyThinking = await ask(WorkersAi2.fakeAi(WorkersAi2.completion(null)).ai);
  expect(onlyThinking).toMatchObject(failure('unreadable'));
  expect(JSON.stringify(onlyThinking)).not.toContain('Robin');
  expect(await ask(WorkersAi2.fakeAi({}).ai)).toMatchObject(failure('no-answer'));
  expect(await ask(WorkersAi2.fakeAi({ response: '{"score":7}' }).ai)).toMatchObject(
    failure('no-answer'),
  );
  expect(await ask(WorkersAi2.fakeAi(null, "5024: JSON Mode couldn't be met").ai)).toMatchObject(
    failure('unreadable'),
  );
});

test('each Workers AI error maps to its problem, and the detail holds the code, never the message', () => {
  const neurons = WorkersAiServer.failureOf(
    new Error('3036: You used up your 10,000 daily neurons, Robin.'),
  );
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
    expect(WorkersAiServer.failureOf(new Error(message)).problem).toBe(problem as never);
  }
});

test('a talk streams only the content of its deltas, never the reasoning, across chunk boundaries, up to [DONE]', async () => {
  const piece = WorkersAi2.chunk({ content: 'the move.' });
  const body = [
    WorkersAi2.chunk({ role: 'assistant', content: '' }),
    WorkersAi2.thinking('Robin asks about the queue.'),
    WorkersAi2.thinking(' The bank says Robin led it.'),
    WorkersAi2.chunk({ content: 'I led ', reasoning: '.', reasoning_content: '.' }),
    piece.slice(0, 40),
    piece.slice(40),
    WorkersAi2.chunk({ content: '' }, 'stop'),
    WorkersAi2.event({
      object: 'chat.completion.chunk',
      choices: [],
      usage: { completion_tokens: 0 },
    }),
    WorkersAi2.closing({
      prompt_tokens: 40,
      completion_tokens: 12,
      prompt_tokens_details: { cached_tokens: 32 },
    }),
    'data: [DONE]\n\n',
    WorkersAi2.chunk({ content: 'after the end' }),
  ];
  const { ai, calls } = WorkersAi2.fakeAi(WorkersAi2.sse(body).stream);
  const outcome = await collect(ai, 'eggers-dev');
  expect(calls[0]?.options?.gateway).toEqual({ id: 'eggers-dev' });
  expect(Result.isSuccess(outcome) ? [...outcome.success] : outcome).toEqual([
    'I led ',
    'the move.',
  ]);
  expect(JSON.stringify(outcome)).not.toContain('Robin');
  expect(calls[0]?.inputs).toEqual({
    messages: [
      { role: 'system', content: 'Answer as the person.' },
      { role: 'user', content: 'The stable part.\n\nFirst question' },
      { role: 'assistant', content: 'First answer' },
      { role: 'user', content: 'Newest question' },
    ],
    max_completion_tokens: 800,
    reasoning_effort: 'low',
    stream: true,
  });
});

test('a talk cut off at its limit, filtered, or answered with no stream or a broken event fails', async () => {
  const named = [
    WorkersAi2.chunk({ content: 'I led' }, 'length'),
    WorkersAi2.closing({ completion_tokens: 400 }),
    'data: [DONE]\n\n',
  ];
  expect(await collect(WorkersAi2.fakeAi(WorkersAi2.sse(named).stream).ai)).toMatchObject(
    failure('too-long'),
  );
  // The closing count of the whole call decides, though the chunks counted less.
  const total = [
    WorkersAi2.chunk({ content: 'I led' }, null, 3),
    WorkersAi2.closing({ completion_tokens: 800 }),
  ];
  expect(await collect(WorkersAi2.fakeAi(WorkersAi2.sse(total).stream).ai)).toMatchObject({
    failure: {
      problem: 'too-long',
      detail: 'The answer stopped at 800 tokens.',
    },
  });
  // With no closing event, the counts of the chunks add up, the thinking too.
  const summed = [
    WorkersAi2.thinking('Hmm.'),
    WorkersAi2.chunk({ reasoning: 'x' }, null, 500),
    WorkersAi2.chunk({ content: 'I' }, null, 299),
  ];
  expect(await collect(WorkersAi2.fakeAi(WorkersAi2.sse(summed).stream).ai)).toMatchObject({
    failure: {
      problem: 'too-long',
      detail: 'The answer stopped at 800 tokens.',
    },
  });
  const filtered = [WorkersAi2.chunk({ content: 'I led' }, 'content_filter'), 'data: [DONE]\n\n'];
  expect(await collect(WorkersAi2.fakeAi(WorkersAi2.sse(filtered).stream).ai)).toMatchObject(
    failure('refused'),
  );
  expect(await collect(WorkersAi2.fakeAi(null, '3036: neurons used up').ai)).toMatchObject(
    failure('busy'),
  );
  expect(await collect(WorkersAi2.fakeAi(WorkersAi2.completion('whole')).ai)).toMatchObject(
    failure('unreadable'),
  );
  const broken = await collect(
    WorkersAi2.fakeAi(WorkersAi2.sse(['data: {"choices": [{"delta": "Robin\n\n']).stream).ai,
  );
  expect(broken).toMatchObject(failure('unreadable'));
  expect(JSON.stringify(broken)).not.toContain('Robin');
});

test('ending a talk early cancels the stream and aborts the request', async () => {
  const { stream, state } = WorkersAi2.sse([WorkersAi2.chunk({ content: 'I led ' })], true);
  const { ai, calls } = WorkersAi2.fakeAi(stream);
  const first = await Effect.runPromise(
    Stream.runCollect(WorkersAiServer.chatWith(ai, undefined, talk, charge).pipe(Stream.take(1))),
  );
  expect([...first]).toEqual(['I led ']);
  expect(state.cancelled).toBe(true);
  expect(calls[0]?.options?.signal?.aborted).toBe(true);
});

test('an answer charges its cost, its neurons or its tokens, a cut-off one too, and only a whole usage', async () => {
  await ask(WorkersAi2.fakeAi(WorkersAi2.completion('{"score":7}')).ai);
  expect(recorded[0]).toBeCloseTo((12 * 0.011) / 1000, 12);
  const noNeurons = WorkersAi2.completion('{"score":7}', 'stop', {
    prompt_tokens: 2840,
    completion_tokens: 99,
    prompt_tokens_details: { cached_tokens: 2752 },
    neurons: null,
  });
  await ask(WorkersAi2.fakeAi(noNeurons).ai);
  expect(recorded[1]).toBeCloseTo((88 * 0.3 + 2752 * 0.006 + 99 * 1.2) / 1_000_000, 12);
  await ask(
    WorkersAi2.fakeAi(
      WorkersAi2.completion(null, 'length', { completion_tokens: 1000, neurons: 100 }),
    ).ai,
  );
  expect(recorded[2]).toBeCloseTo((100 * 0.011) / 1000, 12);
  // Malformed content keeps its usage, which reads apart from it.
  const garbled = { choices: 'not a list', usage: { completion_tokens: 9, neurons: 3 } };
  expect(await ask(WorkersAi2.fakeAi(garbled).ai)).toMatchObject(failure('no-answer'));
  expect(recorded[3]).toBeCloseTo((3 * 0.011) / 1000, 12);
  // No usage, a usage with no output count, or no answer at all charges nothing: the hold stays.
  await ask(WorkersAi2.fakeAi({ ...WorkersAi2.completion('{"score":7}'), usage: undefined }).ai);
  await ask(
    WorkersAi2.fakeAi(
      WorkersAi2.completion('{"score":7}', 'stop', { completion_tokens: undefined, neurons: null }),
    ).ai,
  );
  // An output count of 0 with no prompt count is not a whole usage.
  await ask(
    WorkersAi2.fakeAi(
      WorkersAi2.completion('{"score":7}', 'stop', {
        completion_tokens: 0,
        prompt_tokens: undefined,
        neurons: null,
      }),
    ).ai,
  );
  await ask(WorkersAi2.fakeAi(null, '3040: Capacity temporarily exceeded').ai);
  expect(recorded).toHaveLength(4);
});

test('an answer or a talk with no finish reason, or another one, is not whole', async () => {
  expect(
    await ask(WorkersAi2.fakeAi(WorkersAi2.completion('{"score":7}', null as never)).ai),
  ).toMatchObject(failure('no-answer'));
  expect(
    await ask(WorkersAi2.fakeAi(WorkersAi2.completion('{"score":7}', 'tool_calls')).ai),
  ).toMatchObject(failure('unreadable'));
  // A clean end of the stream after "I led the", with no finish reason, fails and charges nothing.
  const charged = recorded.length;
  const eof = WorkersAi2.sse([
    WorkersAi2.chunk({ content: 'I led ' }),
    WorkersAi2.chunk({ content: 'the' }),
  ]);
  const outcome = await collect(WorkersAi2.fakeAi(eof.stream).ai);
  expect(outcome).toMatchObject(failure('no-answer'));
  expect(recorded).toHaveLength(charged);
  // A stop with no text is no answer either.
  const empty = [
    WorkersAi2.thinking('Hmm.'),
    WorkersAi2.chunk({ content: '' }, 'stop'),
    'data: [DONE]\n\n',
  ];
  expect(await collect(WorkersAi2.fakeAi(WorkersAi2.sse(empty).stream).ai)).toMatchObject(
    failure('unreadable'),
  );
});

test('a finished talk charges the closing count of the whole call, and a cut-short one charges nothing', async () => {
  const body = [
    WorkersAi2.chunk({ content: 'I led' }, 'stop'),
    WorkersAi2.closing({ prompt_tokens: 40, completion_tokens: 12, neurons: 4 }),
    'data: [DONE]\n\n',
  ];
  await collect(WorkersAi2.fakeAi(WorkersAi2.sse(body).stream).ai);
  expect(recorded).toHaveLength(1);
  expect(recorded[0]).toBeCloseTo((4 * 0.011) / 1000, 12);
  // The model's own length stop charges its closing count too.
  const cut = [
    WorkersAi2.chunk({ content: 'I led' }, 'length', 800),
    WorkersAi2.closing({ prompt_tokens: 40, completion_tokens: 800, neurons: 90 }),
    'data: [DONE]\n\n',
  ];
  expect(await collect(WorkersAi2.fakeAi(WorkersAi2.sse(cut).stream).ai)).toMatchObject(
    failure('too-long'),
  );
  expect(recorded).toHaveLength(2);
  // A stop with no closing count, or a malformed one, charges nothing, though its chunks counted.
  const untrailed = [WorkersAi2.chunk({ content: 'I led' }, 'stop', 5), 'data: [DONE]\n\n'];
  await collect(WorkersAi2.fakeAi(WorkersAi2.sse(untrailed).stream).ai);
  const malformed = [
    WorkersAi2.chunk({ content: 'I led' }, 'stop', 5),
    WorkersAi2.closing({ prompt_tokens: 'forty', completion_tokens: 5 }),
    'data: [DONE]\n\n',
  ];
  await collect(WorkersAi2.fakeAi(WorkersAi2.sse(malformed).stream).ai);
  const partial = [
    WorkersAi2.chunk({ content: 'I led' }, 'stop', 5),
    WorkersAi2.closing({ completion_tokens: 5 }),
    'data: [DONE]\n\n',
  ];
  await collect(WorkersAi2.fakeAi(WorkersAi2.sse(partial).stream).ai);
  expect(recorded).toHaveLength(2);
  const open = WorkersAi2.sse(
    [
      WorkersAi2.event({
        object: 'chat.completion.chunk',
        choices: [{ delta: { content: 'I ' } }],
        usage: { completion_tokens: 2, neurons: 1 },
      }),
    ],
    true,
  );
  await Effect.runPromise(
    Stream.runCollect(
      WorkersAiServer.chatWith(WorkersAi2.fakeAi(open.stream).ai, undefined, talk, charge).pipe(
        Stream.take(1),
      ),
    ),
  );
  const broken = WorkersAi2.sse([
    WorkersAi2.chunk({ content: 'I led' }, null, 5),
    'data: {"choices": [\n\n',
  ]);
  expect(await collect(WorkersAi2.fakeAi(broken.stream).ai)).toMatchObject(failure('unreadable'));
  expect(recorded).toHaveLength(2);
});

/** Whether `ModelLive` is connected with these settings and this binding, and what an ask gives. */
const live = (
  env: globalThis.Record<string, string>,
  ai: WorkersAi | null,
  store = Spend.memorySpend(),
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const model = yield* Model2.Model;
      return { connected: model.connected, asked: yield* Effect.result(model.ask(request)) };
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

test('Workers AI is the default provider with its gateway, and with no binding, off, or no Claude key nothing is called', async () => {
  const { ai, calls } = WorkersAi2.fakeAi(WorkersAi2.completion('{"score":2}'));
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

test('the live model settles each call to its cost in the month, and past the budget refuses a call without making it', async () => {
  const store = Spend.memorySpend();
  const month = Budget.monthOf(new Date());
  const { ai, calls } = WorkersAi2.fakeAi(WorkersAi2.completion('{"score":2}'));
  await live({}, ai, store);
  const settled = Effect.runSync(store.month(month));
  expect(settled.spent).toBeCloseTo((12 * 0.011) / 1000, 12);
  expect(settled.held).toBeCloseTo(0, 12);
  store.months.set(month, { spent: 9.999, held: 0 });
  expect(await live({}, ai, store)).toMatchObject({
    connected: true,
    asked: failure('over-budget'),
  });
  expect(calls).toHaveLength(1);
});
