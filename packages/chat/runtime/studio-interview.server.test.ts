import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as Chat from '@repo/chat/contract/chat';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import { ChatTest } from '@repo/chat/testing/chat';
import * as Actor from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import * as Model2 from '@repo/model/testing/model';
import * as Database2 from '@repo/sync/service/database';
import { Effect, Layer } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

function postStudio(body: unknown) {
  return RoutesServer.askStudioRoute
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
}

function run<A, E>(
  model: Layer.Layer<Model>,
  effect: Effect.Effect<
    A,
    E,
    Model | Database2.Database | Layer.Success<ReturnType<typeof ChatTest>>
  >,
) {
  return Effect.runPromise(effect.pipe(Effect.provide(Layer.merge(ChatTest(), model))));
}

test('studio route accepts interview mode, returns validated updates, and refuses excessive coachGaps', async () => {
  const model = Model2.fakeModel();
  model.answer({
    json: {
      reply: 'Got it — what kind of engineering problems energize you most?',
      add: [],
      correct: [],
      job: { title: '', company: '' },
      updates: {
        howIWork: 'I ship small reversible changes.',
        targetProblems: '',
        careerDirection: '',
        workPace: '',
        targetStages: ['early'],
        priorities: ['work', 'growth', 'money'],
      },
    },
  });
  const ok = await run(
    model.layer,
    postStudio({
      mode: 'interview',
      coachGaps: ['Add metrics to Checkout'],
      profileContext: 'Headline: Engineer',
      message:
        'I ship small reversible changes, want early stage roles, and prioritize the work and career growth.',
      turns: [],
      jobs: [],
      details: [],
    }),
  );
  expect(ok.status).toBe(200);
  expect(ok.body).toEqual({
    reply: 'Got it — what kind of engineering problems energize you most?',
    add: [],
    correct: [],
    job: null,
    updates: {
      howIWork: 'I ship small reversible changes.',
      targetStages: ['early'],
      priorities: ['work', 'growth'],
    },
  });

  const tooMany = await run(
    model.layer,
    postStudio({
      mode: 'interview',
      coachGaps: globalThis.Array.from(
        { length: Chat.studioChatLimits.coachGaps + 1 },
        (_, i) => `Gap ${i + 1}`,
      ),
      message: 'Interview me.',
      turns: [],
      jobs: [],
      details: [],
    }),
  );
  expect(tooMany.status).toBe(400);
  expect(model.requests).toHaveLength(1);
});

test('HTTP /studio/chat drops fabricated Globex add/correct/updates on automatic interview opener and false public/growth cues', async () => {
  const at = '2026-12-18T10:00:00.000Z';
  const model = Model2.fakeModel();
  model.answer(
    {
      json: {
        reply: 'Tell me about your projects.',
        add: [{ project: 'P1', text: 'Built Globex checkout engine.' }],
        correct: [{ fact: 'F1', text: 'Cut Globex failed payments to 0.2%.' }],
        job: { title: '', company: '' },
        updates: { howIWork: 'I build Globex pipelines.', targetStages: ['public'] },
      },
    },
    {
      json: {
        reply: 'What else do you build?',
        add: [],
        correct: [],
        job: { title: '', company: '' },
        updates: { targetStages: ['public'], priorities: ['growth'] },
      },
    },
  );

  const result = await run(
    model.layer,
    Effect.gen(function* () {
      const ctx = { db: yield* Database2.Database, actor: Actor.testActor };
      yield* addRoleServer.run(
        { id: 'r1', employer: 'Quill', title: 'Engineer', start: '2022-01', at },
        ctx,
      );
      yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Payments', at }, ctx);
      yield* addFactServer.run(
        { id: 'f1', projectId: 'p1', text: 'Failed payments fell to 0.6%.', at },
        ctx,
      );

      const openerRes = yield* postStudio({
        mode: 'interview',
        message: 'Interview me to fill gaps in my knowledge bank and career direction.',
        turns: [],
        jobs: [],
        details: [],
      });
      const techCueRes = yield* postStudio({
        mode: 'interview',
        message: 'I maintain public APIs and machine learning systems.',
        turns: [],
        jobs: [],
        details: [],
      });
      return { openerRes, techCueRes };
    }),
  );

  expect(result.openerRes.status).toBe(200);
  expect(result.openerRes.body).toEqual({
    reply: 'Tell me about your projects.',
    add: [],
    correct: [],
    job: null,
  });
  expect(result.techCueRes.status).toBe(200);
  expect(result.techCueRes.body).toEqual({
    reply: 'What else do you build?',
    add: [],
    correct: [],
    job: null,
  });
});

test('HTTP /studio/chat rejects ungrounded weekend inventions in default mode add/correct and rejects negated preferences', async () => {
  const at = '2026-12-18T10:30:00.000Z';
  const model = Model2.fakeModel();
  model.answer(
    {
      json: {
        reply: 'Noted.',
        add: [{ project: 'P1', text: 'I prefer remote work on weekends' }],
        correct: [{ fact: 'F1', text: 'I prefer remote work on weekends' }],
        job: { title: '', company: '' },
      },
    },
    {
      json: {
        reply: 'Got it.',
        add: [{ project: 'P1', text: 'I prefer remote work' }],
        correct: [{ fact: 'F1', text: 'I prefer remote work' }],
        job: { title: '', company: '' },
        updates: { howIWork: 'I prefer remote work', targetStages: ['public'] },
      },
    },
  );

  const result = await run(
    model.layer,
    Effect.gen(function* () {
      const ctx = { db: yield* Database2.Database, actor: Actor.testActor };
      yield* addRoleServer.run(
        { id: 'r1', employer: 'Quill', title: 'Engineer', start: '2022-01', at },
        ctx,
      );
      yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Core', at }, ctx);
      yield* addFactServer.run(
        { id: 'f1', projectId: 'p1', text: 'Built core services.', at },
        ctx,
      );
      const defaultInvented = yield* postStudio({
        message: 'I prefer remote work.',
        turns: [],
        jobs: [],
        details: [],
      });
      const negatedPref = yield* postStudio({
        mode: 'interview',
        message: 'I do not prefer remote work and avoid early-stage startups and public companies.',
        turns: [{ said: 'I prefer remote work and public companies.', answer: 'Got it.' }],
        jobs: [],
        details: [],
      });
      return { defaultInvented, negatedPref };
    }),
  );

  expect(result.defaultInvented.status).toBe(200);
  expect(result.defaultInvented.body).toEqual({
    reply: 'Noted.',
    add: [],
    correct: [],
    job: null,
  });
  expect(result.negatedPref.status).toBe(200);
  expect(result.negatedPref.body).toEqual({
    reply: 'Got it.',
    add: [],
    correct: [],
    job: null,
  });
});

const mockJson = (
  claim: string,
  updates: globalThis.Record<string, unknown>,
  correct: ReadonlyArray<{ readonly fact: string; readonly text: string }> = [],
) => ({
  json: {
    reply: 'Understood.',
    add: [{ project: 'P1', text: claim }],
    correct,
    job: { title: '', company: '' },
    updates,
  },
});

test('HTTP /studio/chat rejects trailing-negation reversals and comma-separated stage avoidance in both modes', async () => {
  type GuardCase = {
    readonly mode?: 'interview';
    readonly message: string;
    readonly turns: ReadonlyArray<{ readonly said: string; readonly answer: string }>;
  };
  const both = (message: string, turns: GuardCase['turns'] = []): ReadonlyArray<GuardCase> => [
    { message, turns },
    { mode: 'interview', message, turns },
  ];
  const bothMsgs = [
    'I avoid early-stage, growth-stage and public companies because I have better options.',
    'I avoid early-stage, growth-stage and public companies whose teams have slow releases.',
    'I avoid early-stage, growth-stage and public companies I have interviewed with.',
    'I avoid early-stage, growth-stage and public companies my friends have interviewed with.',
    'I avoid early-stage, growth-stage, public companies friends have interviewed with.',
    'I avoid early-stage, growth-stage, public companies like Apple.',
    'I avoid early-stage, growth-stage, public companies family members have interviewed with.',
    'I am not interested in early-stage, growth-stage, public companies like Apple.',
    'I avoid early-stage, growth-stage, public companies friends or I have interviewed with.',
    'I have no real interest in early-stage, growth-stage, public companies like Apple.',
    'I have no interest whatsoever in early-stage, growth-stage, public companies.',
    'Public companies are something I have no real interest in.',
    'Public companies are something I have absolutely no interest in.',
    'Public companies are something I am not really interested in.',
    'Public companies are something I am no longer interested in.',
    'I am not really interested in early-stage, growth-stage, public companies like Apple.',
    'I am no longer interested in early-stage, growth-stage, public companies like Apple.',
    'Public companies are something I used to prefer but now avoid.',
    'I used to prefer public companies, but I avoid them now.',
    'Public companies are something I used to prefer, but I am not interested anymore.',
    'I used to prefer public companies, but I now actively avoid them.',
    'I used to prefer public companies, but I avoid them these days.',
    'Public companies are something I used to prefer but now actively avoid.',
    'I used to prefer public companies, but I rule them out these days.',
    'I used to prefer public companies, but I filter them out these days.',
    'I used to prefer public companies, but I now rule them all out.',
    'I used to prefer public companies, but in 2026 I avoid them.',
    'I used to prefer public companies, but in 2026, I avoid them.',
    'I used to prefer public companies, but I now pass them up.',
    'I used to prefer public companies, but I now pass right on them.',
    'I used to prefer public companies, but at present, I avoid them.',
    'I used to prefer public companies, but this year, I avoid them.',
    'I used to prefer public companies, but I avoid them 100% of the time.',
    'I used to prefer public companies, but at this point in time, I avoid them.',
    'I used to prefer public companies, but starting today, I avoid them.',
    'I used to prefer public companies, but since my last role, I avoid them.',
    'I used to prefer public companies, but at this point in time I am not interested anymore.',
    'I used to prefer public companies, but now that my priorities have changed, I avoid them.',
    'I used to prefer public companies, but since I switched to remote work, I avoid them.',
    'I used to prefer public companies, but since switching to remote work, I avoid them.',
  ];
  const guardCases: ReadonlyArray<GuardCase> = [
    ...both('Actually remote work is not what I prefer.', [
      { said: 'I prefer remote work.', answer: 'Noted.' },
    ]),
    {
      mode: 'interview',
      message: 'I avoid early-stage, growth-stage, and public companies.',
      turns: [],
    },
    ...both('Remote work is something that I do not prefer.', [
      { said: 'I prefer remote work.', answer: 'Noted.' },
    ]),
    {
      mode: 'interview',
      message: 'I avoid early-stage, growth-stage and public companies.',
      turns: [],
    },
    ...bothMsgs.flatMap((msg) => both(msg)),
  ];
  const allowCases = [
    "I prefer public companies and don't reject them.",
    "I prefer public companies and don't actively avoid them.",
    "I prefer public companies and don't automatically rule them out.",
    'I prefer public companies and never intentionally filter them out.',
    'I prefer public companies. Hybrid work, I avoid it.',
    'I prefer public companies. On the subject of hybrid work, I avoid it.',
    'I prefer public companies. Since hybrid work requires commuting, I avoid it.',
  ].flatMap((message) =>
    (['default', 'interview'] as const).map((mode) => ({ mode, message, turns: [] })),
  );
  const model = Model2.fakeModel();
  model.answer(
    ...guardCases.map((item) => {
      const claim = /public/iu.test(item.message)
        ? 'I prefer public companies.'
        : 'I prefer remote work';
      return mockJson(claim, { howIWork: claim, targetStages: ['early', 'growth', 'public'] }, [
        { fact: 'F1', text: claim },
      ]);
    }),
    ...allowCases.map(() =>
      mockJson('I prefer public companies.', {
        howIWork: 'I prefer public companies.',
        targetStages: ['public'],
      }),
    ),
  );

  const at = '2026-12-18T10:30:00.000Z';
  const result = await run(
    model.layer,
    Effect.gen(function* () {
      const ctx = { db: yield* Database2.Database, actor: Actor.testActor };
      yield* addRoleServer.run(
        { id: 'r1', employer: 'Quill', title: 'Engineer', start: '2022-01', at },
        ctx,
      );
      yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Core', at }, ctx);
      yield* addFactServer.run(
        { id: 'f1', projectId: 'p1', text: 'Built core services.', at },
        ctx,
      );
      const guardResponses: { readonly status: number; readonly body: unknown }[] = [];
      for (const item of guardCases) {
        guardResponses.push(yield* postStudio({ ...item, jobs: [], details: [] }));
      }
      const allowResponses: { readonly status: number; readonly body: unknown }[] = [];
      for (const item of allowCases) {
        allowResponses.push(yield* postStudio({ ...item, jobs: [], details: [] }));
      }
      return { guardResponses, allowResponses };
    }),
  );

  for (const res of result.guardResponses) {
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: 'Understood.', add: [], correct: [], job: null });
  }
  for (const res of result.allowResponses) {
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      reply: 'Understood.',
      add: [{ projectId: 'p1', projectName: 'Core', text: 'I prefer public companies.' }],
      correct: [],
      job: null,
      updates: { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    });
  }
});
