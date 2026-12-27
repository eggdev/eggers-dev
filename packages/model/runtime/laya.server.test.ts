import { expect, test } from 'bun:test';

import * as LayaServer from '@repo/model/runtime/laya.server';
import { LayaBinding } from '@repo/model/service/decision-binding';
import type { LayaTransport } from '@repo/model/service/decision-binding';
import { DecisionModel } from '@repo/model/service/decision-model';
import type { DecisionQuestion } from '@repo/model/service/decision-model';
import { ConfigProvider, Effect, Layer, Schema } from 'effect';

const decodeStates = Schema.decodeUnknownSync(
  Schema.Struct({ states: Schema.Array(Schema.String) }),
);

const sampleQuestions: Readonly<globalThis.Record<string, DecisionQuestion>> = {
  career_relevant: {
    type: 'noul',
    instructions: 'Does this job fit a software engineering career?',
  },
  fit_tier: {
    type: 'score',
    instructions: 'Rate fit tier from 0 to 4.',
    criteria: ['0 - skip', '1 - weak', '2 - maybe', '3 - good', '4 - strong'],
  },
  level_match: {
    type: 'choice',
    instructions: 'Level match?',
    criteria: { match: 'Same level', under: 'Too senior', over: 'Too junior' },
  },
};

const sampleAnswer = {
  model: 'multilingual',
  answers: {
    career_relevant: { type: 'noul', noul: 0.92, confidence: 0.92, answer_confidence: 0.91 },
    fit_tier: {
      type: 'score',
      score: 3.4,
      probabilities: { '0': 0.02, '1': 0.03, '2': 0.1, '3': 0.25, '4': 0.6 },
      confidence: 0.55,
      answer_confidence: 0.78,
    },
    level_match: {
      type: 'choice',
      choice: 'match',
      probabilities: { match: 0.88, under: 0.07, over: 0.05 },
      confidence: 0.8,
      answer_confidence: 0.87,
    },
  },
  usage: { input_tokens: 140, output_tokens: 0 },
};

function fakeTransport(
  handler: (
    path: string,
    body: unknown,
    signal?: AbortSignal | null,
  ) => Response | Promise<Response>,
) {
  const calls: { path: string; body: unknown }[] = [];
  const transport: LayaTransport = {
    fetch: (path, init) => {
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ path, body });
      return Promise.resolve(handler(path, body, init.signal));
    },
  };
  return { transport, calls };
}

const runFail = (transport: LayaTransport, within?: '20 millis') =>
  Effect.runPromise(
    Effect.result(
      LayaServer.layaDecisionWith(transport, within ? { within } : {}).decide({
        state: 'x',
        questions: sampleQuestions,
      }),
    ),
  );

test('decide posts Laya single payload using instructions and decodes calibrated answers', async () => {
  const { transport, calls } = fakeTransport(() => Response.json(sampleAnswer));
  const decision = LayaServer.layaDecisionWith(transport);
  const result = await Effect.runPromise(
    decision.decide({ state: 'Profile\nPosting', questions: sampleQuestions, maxLen: 2048 }),
  );
  expect(calls).toHaveLength(1);
  expect(calls[0]).toEqual({
    path: '/v1/systemone',
    body: {
      state: 'Profile\nPosting',
      questions: sampleQuestions,
      model: 'multilingual',
      max_len: 2048,
    },
  });
  expect(result).toEqual({
    model: 'multilingual',
    answers: {
      career_relevant: { type: 'noul', noul: 0.92, confidence: 0.92, answerConfidence: 0.91 },
      fit_tier: {
        type: 'score',
        score: 3.4,
        probabilities: { '0': 0.02, '1': 0.03, '2': 0.1, '3': 0.25, '4': 0.6 },
        confidence: 0.55,
        answerConfidence: 0.78,
      },
      level_match: {
        type: 'choice',
        choice: 'match',
        probabilities: { match: 0.88, under: 0.07, over: 0.05 },
        confidence: 0.8,
        answerConfidence: 0.87,
      },
    },
    usage: { inputTokens: 140, outputTokens: 0 },
  });
});

test('decideBatch chunks states above the batch size and returns empty array for zero states', async () => {
  const { transport, calls } = fakeTransport((_path, body) => {
    const { states } = decodeStates(body);
    return Response.json({
      results: states.map((s, idx) => ({
        ...sampleAnswer,
        usage: { input_tokens: 10 + idx + s.length, output_tokens: 0 },
      })),
    });
  });
  const decision = LayaServer.layaDecisionWith(transport, { batchSize: 2 });
  expect(
    await Effect.runPromise(decision.decideBatch({ states: [], questions: sampleQuestions })),
  ).toEqual([]);
  expect(calls).toHaveLength(0);

  const batch = await Effect.runPromise(
    decision.decideBatch({
      states: ['a', 'bb', 'ccc', 'dddd', 'eeeee'],
      questions: sampleQuestions,
    }),
  );
  expect(calls).toHaveLength(3);
  expect(calls.map((c) => decodeStates(c.body).states)).toEqual([
    ['a', 'bb'],
    ['ccc', 'dddd'],
    ['eeeee'],
  ]);
  expect(calls[0]?.path).toBe('/v1/systemone/batch');
  expect(batch.map((r) => r.usage.inputTokens)).toEqual([11, 13, 13, 15, 15]);
});

test('maps HTTP statuses, invalid payloads, missing answers and timeouts to DecisionFailed problems', async () => {
  for (const [status, expectedProblem] of [
    [429, 'busy'],
    [503, 'busy'],
    [400, 'rejected'],
    [413, 'rejected'],
    [422, 'rejected'],
    [500, 'no-answer'],
  ] as const) {
    const { transport } = fakeTransport(() => new Response('sensitive-body-text', { status }));
    const outcome = await Effect.runPromise(
      Effect.result(
        LayaServer.layaDecisionWith(transport).decide({
          state: 'SecretProfile',
          questions: sampleQuestions,
        }),
      ),
    );
    expect(outcome).toMatchObject({ _tag: 'Failure', failure: { problem: expectedProblem } });
    expect(JSON.stringify(outcome)).not.toContain('sensitive-body-text');
    expect(JSON.stringify(outcome)).not.toContain('SecretProfile');
  }

  const invalidJson = fakeTransport(() => new Response('{not json'));
  expect(await runFail(invalidJson.transport)).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'unreadable' },
  });

  const missingQuestion = fakeTransport(() =>
    Response.json({
      model: 'multilingual',
      answers: { career_relevant: sampleAnswer.answers.career_relevant },
    }),
  );
  expect(await runFail(missingQuestion.transport)).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'unreadable' },
  });

  const slow = fakeTransport(
    (_path, _body, signal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  );
  expect(await runFail(slow.transport, '20 millis')).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'no-answer' },
  });
});

test('clamps batchSize override, rejects empty choice probabilities, and aborts/cancels stalled response bodies', async () => {
  const { transport: clampTransport, calls: clampCalls } = fakeTransport((_path, body) => {
    const { states } = decodeStates(body);
    return Response.json({ results: states.map(() => sampleAnswer) });
  });
  await Effect.runPromise(
    LayaServer.layaDecisionWith(clampTransport, { batchSize: 32 }).decideBatch({
      states: globalThis.Array.from({ length: 33 }, (_, i) => `s${i}`),
      questions: sampleQuestions,
    }),
  );
  expect(clampCalls.map((c) => decodeStates(c.body).states.length)).toEqual([16, 16, 1]);

  const { transport: lowTransport, calls: lowCalls } = fakeTransport((_path, body) => {
    const { states } = decodeStates(body);
    return Response.json({ results: states.map(() => sampleAnswer) });
  });
  await Effect.runPromise(
    LayaServer.layaDecisionWith(lowTransport, { batchSize: 0 }).decideBatch({
      states: ['a', 'b'],
      questions: sampleQuestions,
    }),
  );
  expect(lowCalls.map((c) => decodeStates(c.body).states.length)).toEqual([1, 1]);

  const emptyProbs = fakeTransport(() =>
    Response.json({
      model: 'multilingual',
      answers: {
        ...sampleAnswer.answers,
        level_match: {
          type: 'choice',
          choice: 'match',
          probabilities: {},
          confidence: 0.9,
          answer_confidence: 0.9,
        },
      },
    }),
  );
  expect(await runFail(emptyProbs.transport)).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'unreadable' },
  });

  const unknownChoice = fakeTransport(() =>
    Response.json({
      model: 'multilingual',
      answers: {
        ...sampleAnswer.answers,
        level_match: {
          type: 'choice',
          choice: 'bogus',
          probabilities: { bogus: 0.9 },
          confidence: 0.9,
          answer_confidence: 0.9,
        },
      },
    }),
  );
  expect(await runFail(unknownChoice.transport)).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'unreadable' },
  });

  const unknownProbKey = fakeTransport(() =>
    Response.json({
      model: 'multilingual',
      answers: {
        ...sampleAnswer.answers,
        level_match: {
          type: 'choice',
          choice: 'match',
          probabilities: { match: 0, unknown: 1 },
          confidence: 0.9,
          answer_confidence: 0.9,
        },
      },
    }),
  );
  expect(await runFail(unknownProbKey.transport)).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'unreadable' },
  });

  let signalRef: AbortSignal | null | undefined;
  let canceled = false;
  const stalledBody = fakeTransport((_path, _body, signal) => {
    signalRef = signal;
    const stream = new ReadableStream<Uint8Array>({
      pull() {
        return new Promise(() => {
          /* intentionally stalled stream */
        });
      },
      cancel() {
        canceled = true;
        return new Promise(() => {
          /* intentionally wedged cancel promise */
        });
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'application/json' } });
  });
  const startedMs = Date.now();
  const timedOut = await runFail(stalledBody.transport, '20 millis');
  const elapsedMs = Date.now() - startedMs;
  expect(timedOut).toMatchObject({ _tag: 'Failure', failure: { problem: 'no-answer' } });
  expect(elapsedMs).toBeLessThan(150);
  expect(signalRef?.aborted).toBe(true);
  expect(canceled).toBe(true);
});

const runLive = (env: globalThis.Record<string, string>, binding: LayaTransport | null) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const model = yield* DecisionModel;
      return {
        connected: model.connected,
        outcome: yield* Effect.result(model.decide({ state: 's', questions: sampleQuestions })),
      };
    }).pipe(
      Effect.provide(
        LayaServer.DecisionModelLive.pipe(
          Layer.provide(Layer.succeed(LayaBinding)(binding)),
          Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env }))),
        ),
      ),
    ),
  );

test('DecisionModelLive uses LayaBinding by default, disconnects on off or missing transport, and validates LAYA_BASE_URL', async () => {
  const { transport, calls } = fakeTransport(() => Response.json(sampleAnswer));

  expect(await runLive({}, transport)).toMatchObject({
    connected: true,
    outcome: { _tag: 'Success' },
  });
  expect(calls).toHaveLength(1);

  expect(await runLive({ DECISION_PROVIDER: 'off' }, transport)).toMatchObject({
    connected: false,
    outcome: { _tag: 'Failure', failure: { problem: 'not-connected' } },
  });
  expect(await runLive({}, null)).toMatchObject({
    connected: false,
    outcome: { _tag: 'Failure', failure: { problem: 'not-connected' } },
  });
  expect(calls).toHaveLength(1);

  expect(LayaServer.layaHttpTransport('')).toBeNull();
  expect(LayaServer.layaHttpTransport('ftp://laya.local')).toBeNull();
  expect(LayaServer.layaHttpTransport('not a url')).toBeNull();
  expect(LayaServer.layaHttpTransport('http://127.0.0.1:8000/')).not.toBeNull();
});

test('decide and decideBatch forward structured key-value DecisionState payloads verbatim', async () => {
  const { transport, calls } = fakeTransport((path) =>
    path.endsWith('/batch')
      ? Response.json({ results: [sampleAnswer, sampleAnswer] })
      : Response.json(sampleAnswer),
  );
  const decision = LayaServer.layaDecisionWith(transport);
  const state = {
    title: 'Senior Software Engineer',
    department: 'Engineering',
    description: 'Build distributed TypeScript systems.',
  };

  await Effect.runPromise(decision.decide({ state, questions: sampleQuestions }));
  await Effect.runPromise(
    decision.decideBatch({ states: [state, 'plain fallback'], questions: sampleQuestions }),
  );

  expect(calls).toEqual([
    {
      path: '/v1/systemone',
      body: { state, questions: sampleQuestions, model: 'multilingual', max_len: 1024 },
    },
    {
      path: '/v1/systemone/batch',
      body: {
        states: [state, 'plain fallback'],
        questions: sampleQuestions,
        model: 'multilingual',
        max_len: 1024,
      },
    },
  ]);
});
