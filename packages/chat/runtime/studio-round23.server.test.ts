import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as StudioChat from '@repo/chat/service/studio-chat';
import { ChatTest } from '@repo/chat/testing/chat';
import * as Actor from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import * as Model2 from '@repo/model/testing/model';
import * as Database2 from '@repo/sync/service/database';
import { Effect, Layer } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

const at = '2026-12-18T11:00:00.000Z';
const meta = { private: false, createdAt: at, updatedAt: at };

const postStudio = (body: unknown) =>
  RoutesServer.askStudioRoute
    .handle(
      HttpServerRequest.fromWeb(
        new Request('http://api.test/studio/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      ),
    )
    .pipe(
      Effect.map((response) => HttpServerResponse.toWeb(response)),
      Effect.flatMap((response) =>
        Effect.promise(async () => ({
          status: response.status,
          body: (await response.json()) as unknown,
        })),
      ),
    );

const runChat = <A, E>(
  model: Layer.Layer<Model>,
  effect: Effect.Effect<
    A,
    E,
    Model | Database2.Database | Layer.Success<ReturnType<typeof ChatTest>>
  >,
) => Effect.runPromise(effect.pipe(Effect.provide(Layer.merge(ChatTest(), model))));

const mockReply = (claim: string, updates: globalThis.Record<string, unknown>) => ({
  json: {
    reply: 'Understood.',
    add: [{ project: 'P1', text: claim }],
    correct: [{ fact: 'F1', text: claim }],
    job: { title: '', company: '' },
    updates,
  },
});

const unitPrompt = StudioChat.studioPromptOf({
  roles: [
    {
      id: 'r1',
      kind: 'job',
      employer: 'Quill',
      title: 'Engineer',
      start: '2022-01',
      end: '',
      ...meta,
    },
  ],
  projects: [
    {
      id: 'p1',
      roleId: 'r1',
      name: 'Margin',
      context: '',
      action: '',
      result: '',
      learning: '',
      ...meta,
    },
  ],
  facts: [{ id: 'f1', projectId: 'p1', text: 'Tracked margin shifts.', ...meta }],
});

test('HTTP /studio/chat rejects swapped/sign-flipped metrics, +12% from 12%, and while-frame reversals while keeping possessive-frame controls', async () => {
  const rejectCases: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> =
    [
      [
        'Gross margin was -12% and net margin was 12%.',
        'Gross margin was 12% and net margin was -12%.',
        { howIWork: 'Gross margin was 12% and net margin was -12%.' },
      ],
      ['Gross margin was 12%.', 'Gross margin was +12%.', { howIWork: 'Gross margin was +12%.' }],
      ['Gross margin was 12%.', 'Gross margin was + 12%.', { howIWork: 'Gross margin was + 12%.' }],
      ['Gross margin was - 12%.', 'Gross margin was 12%.', { howIWork: 'Gross margin was 12%.' }],
      ['Gross margin was 12%.', 'Gross margin was - 12%.', { howIWork: 'Gross margin was - 12%.' }],
      [
        'I used to prefer public companies, but while working remotely, I avoid them.',
        'I prefer public companies.',
        { howIWork: 'I prefer public companies.', targetStages: ['public'] },
      ],
      [
        'I used to prefer public companies, but while I work remotely, I avoid them.',
        'I prefer public companies.',
        { howIWork: 'I prefer public companies.', targetStages: ['public'] },
      ],
      [
        'I used to prefer public companies, but although I went remote, I avoid them.',
        'I prefer public companies.',
        { howIWork: 'I prefer public companies.', targetStages: ['public'] },
      ],
    ];
  const allowCases: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin was -12% and net margin was 12%.',
      { howIWork: 'Gross margin was -12% and net margin was 12%.' },
    ],
    ['Gross margin was - 12%.', 'Gross margin was -12%.', { howIWork: 'Gross margin was -12%.' }],
    [
      'I prefer public companies. Since my hybrid work requires commuting, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
  ];

  for (const mode of ['default', 'interview'] as const) {
    for (const [message, claim, updates] of rejectCases) {
      const checked = StudioChat.checkedAnswer(unitPrompt, mockReply(claim, updates).json, {
        mode,
        jobs: [],
        details: [],
        turns: [],
        message,
      });
      expect(checked.add).toEqual([]);
      expect(checked.correct).toEqual([]);
      expect(checked.updates).toBeUndefined();
    }
    for (const [message, claim, updates] of allowCases) {
      const checked = StudioChat.checkedAnswer(unitPrompt, mockReply(claim, updates).json, {
        mode,
        jobs: [],
        details: [],
        turns: [],
        message,
      });
      expect(checked.add).toHaveLength(1);
      expect(checked.correct).toHaveLength(1);
      expect(checked.updates).toEqual(updates);
    }
  }

  const allReqs = [...rejectCases, ...allowCases].flatMap(([message, claim, updates]) =>
    (['default', 'interview'] as const).map((mode) => ({ mode, message, claim, updates })),
  );
  const model = Model2.fakeModel();
  model.answer(...allReqs.map((r) => mockReply(r.claim, r.updates)));

  const responses = await runChat(
    model.layer,
    Effect.gen(function* () {
      const ctx = { db: yield* Database2.Database, actor: Actor.testActor };
      yield* addRoleServer.run(
        { id: 'r1', employer: 'Quill', title: 'Engineer', start: '2022-01', at },
        ctx,
      );
      yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Margin', at }, ctx);
      yield* addFactServer.run(
        { id: 'f1', projectId: 'p1', text: 'Tracked margin shifts.', at },
        ctx,
      );
      const out = [];
      for (const item of allReqs) {
        out.push(
          yield* postStudio({
            mode: item.mode,
            message: item.message,
            turns: [],
            jobs: [],
            details: [],
          }),
        );
      }
      return out;
    }),
  );

  const rejectCount = rejectCases.length * 2;
  for (const res of responses.slice(0, rejectCount)) {
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: 'Understood.', add: [], correct: [], job: null });
  }
  for (const [idx, res] of responses.slice(rejectCount).entries()) {
    const req = allReqs[rejectCount + idx];
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      reply: 'Understood.',
      add: [{ projectId: 'p1', projectName: 'Margin', text: req?.claim }],
      correct: [
        { factId: 'f1', projectName: 'Margin', before: 'Tracked margin shifts.', text: req?.claim },
      ],
      job: null,
      updates: req?.updates,
    });
  }
});

test('HTTP /studio/chat rejects Round-24 conjunction reversals, attached unit swaps, and sentence-split metric swaps across all modes and fields', async () => {
  const { chatNumbersIn, hasChatMetricMismatch } =
    await import('@repo/chat/service/studio-metric-grounding');
  expect(chatNumbersIn('- 3+ years running queues')).toEqual(['3']);
  expect(chatNumbersIn('+ 5 years building APIs')).toEqual(['5']);
  expect(chatNumbersIn('-12bps spread')).toEqual(['-12']);
  expect(chatNumbersIn('10bps - 12bps')).toEqual(['10', '12']);
  expect(
    hasChatMetricMismatch('Gross margin? It was -12 bps. Net margin? It was 12 bps.', [
      'Gross margin was -12bps and net margin was 12bps.',
    ]),
  ).toBe(false);

  const conjList = [
    'while',
    'whilst',
    'whenever',
    'wherever',
    'although',
    'though',
    'unless',
    'even though',
    'even if',
    'whereas',
  ];
  const rejectAll = [
    ...conjList.map(
      (conj) =>
        [
          `I used to prefer public companies, but ${conj} my friends like them, I avoid them.`,
          'I prefer public companies.',
          { howIWork: 'I prefer public companies.', targetStages: ['public'] },
        ] as const,
    ),
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin was 12bps and net margin was -12bps.',
      {
        howIWork: 'Gross margin was 12bps and net margin was -12bps.',
        targetProblems: 'Gross margin was 12bps and net margin was -12bps.',
        careerDirection: 'Gross margin was 12bps and net margin was -12bps.',
        workPace: 'Gross margin was 12bps and net margin was -12bps.',
      },
    ],
    [
      'Cache delta was -12kb and heap delta was 12kb.',
      'Cache delta was 12kb and heap delta was -12kb.',
      { howIWork: 'Cache delta was 12kb and heap delta was -12kb.' },
    ],
    [
      'Read latency was -12µs and write latency was 12µs.',
      'Read latency was 12µs and write latency was -12µs.',
      { howIWork: 'Read latency was 12µs and write latency was -12µs.' },
    ],
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin? It was 12%. Net margin? It was -12%.',
      { howIWork: 'Gross margin? It was 12%. Net margin? It was -12%.' },
    ],
    ['Gross margin was -12% and net margin was 12%.', 'It was 12%.', { howIWork: 'It was 12%.' }],
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin? It was 12bps. Net margin? It was -12bps.',
      { howIWork: 'Gross margin? It was 12bps. Net margin? It was -12bps.' },
    ],
    [
      'Gross margin was -12% and net margin was 12%.',
      'It was 12% for gross margin. It was -12% for net margin.',
      { howIWork: 'It was 12% for gross margin. It was -12% for net margin.' },
    ],
  ] as const;

  const allowAll = [
    [
      'I prefer public companies. Since my new hybrid work requires commuting, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Since my previous hybrid work required commuting, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. After my new hybrid work, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Because of my previous hybrid work, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. While Go is popular, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin? It was -12bps. Net margin? It was 12bps.',
      { howIWork: 'Gross margin? It was -12bps. Net margin? It was 12bps.' },
    ],
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin? It was -12%. Net margin? It was 12%.',
      { howIWork: 'Gross margin? It was -12%. Net margin? It was 12%.' },
    ],
  ] as const;

  const reqs = [...rejectAll, ...allowAll].flatMap(([message, claim, updates]) =>
    (['default', 'interview'] as const).map((mode) => ({ mode, message, claim, updates })),
  );
  const model = Model2.fakeModel();
  model.answer(...reqs.map((r) => mockReply(r.claim, r.updates)));

  const responses = await runChat(
    model.layer,
    Effect.gen(function* () {
      const ctx = { db: yield* Database2.Database, actor: Actor.testActor };
      yield* addRoleServer.run(
        { id: 'r1', employer: 'Quill', title: 'Engineer', start: '2022-01', at },
        ctx,
      );
      yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Margin', at }, ctx);
      yield* addFactServer.run(
        { id: 'f1', projectId: 'p1', text: 'Tracked margin shifts.', at },
        ctx,
      );
      const out = [];
      for (const item of reqs) {
        out.push(
          yield* postStudio({
            mode: item.mode,
            message: item.message,
            turns: [],
            jobs: [],
            details: [],
          }),
        );
      }
      return out;
    }),
  );

  const rejectCount = rejectAll.length * 2;
  for (const res of responses.slice(0, rejectCount)) {
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: 'Understood.', add: [], correct: [], job: null });
  }
  for (const [idx, res] of responses.slice(rejectCount).entries()) {
    const req = reqs[rejectCount + idx];
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      reply: 'Understood.',
      add: [{ projectId: 'p1', projectName: 'Margin', text: req?.claim }],
      correct: [
        { factId: 'f1', projectName: 'Margin', before: 'Tracked margin shifts.', text: req?.claim },
      ],
      job: null,
      updates: req?.updates,
    });
  }
});
