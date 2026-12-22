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

const at = '2026-12-31T00:00:00.000Z';
const meta = { private: false, createdAt: at, updatedAt: at };
type ChatAnswerBody = {
  readonly add?: ReadonlyArray<{ readonly text: string }>;
  readonly correct?: ReadonlyArray<{ readonly text: string }>;
  readonly updates?: globalThis.Record<string, unknown>;
};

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
          body: (await response.json()) as ChatAnswerBody,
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
const allFields = (claim: string) => ({
  howIWork: claim,
  targetProblems: claim,
  careerDirection: claim,
  workPace: claim,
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
  facts: [{ id: 'f1', projectId: 'p1', text: 'Tracked latency and stage fit.', ...meta }],
});

type ChatCase = {
  readonly id: string;
  readonly source: string;
  readonly claim: string;
  readonly accept: boolean;
  readonly stages?: ReadonlyArray<string>;
};

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'so-many-sched',
    source: 'We never scheduled so many meetings productivity dropped.',
    claim: 'Productivity dropped.',
    accept: false,
  },
  {
    id: 'so-many-pub',
    source: 'I never contacted so many public companies recruiters were overwhelmed.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'so-that-lat',
    source: "I didn't design it so that latency increases.",
    claim: 'Increase latency.',
    accept: false,
  },
  {
    id: 'so-that-pub',
    source: 'I did not change jobs so that I prefer public companies.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'res-queue-large',
    source: 'The queue never grew so large requests dropped.',
    claim: 'Requests dropped.',
    accept: false,
  },
  {
    id: 'small-teams-tp',
    source: 'Latency did not rise so small teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'large-teams-tp',
    source: 'Latency did not rise so large teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'we-tp-that-day',
    source: 'Latency did not rise so we increased throughput that day.',
    claim: 'Increase throughput.',
    accept: true,
  },
  ...[
    'must not rise so slightly above 28 million dropped packets',
    'must not rise so slightly above 28 thousand dropped packets',
    'must not rise so slightly above 28 silently dropped packets',
    'must not rise so slightly above 28 accidentally dropped packets',
  ].map((clause, i): ChatCase => ({
    id: `bound-mod-${i}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 ${clause}.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
  ...[
    'starting the first full workweek of June',
    'starting the first two weeks of April',
    'starting the first financial quarter',
    'starting the first three business days of Q2',
  ].map((tail, i): ChatCase => ({
    id: `ord-mod-${i}`,
    source: `I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months ${tail}.`,
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  })),
  ...[
    'starting the fifth venture',
    'starting the first business venture',
    'starting the first two ventures',
  ].map((tail, i): ChatCase => ({
    id: `ord-ctrl-${i}`,
    source: `I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas ${tail}.`,
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  })),
];

const assertAnswer = (body: ChatAnswerBody, item: ChatCase, label: string) => {
  const want = item.accept ? [item.claim] : [];
  expect(
    (body.add ?? []).map((x) => x.text),
    label,
  ).toEqual(want);
  expect(
    (body.correct ?? []).map((x) => x.text),
    label,
  ).toEqual(want);
  for (const field of ['howIWork', 'targetProblems', 'careerDirection', 'workPace']) {
    expect(body.updates?.[field] ?? '', `${label}:${field}`).toBe(item.accept ? item.claim : '');
  }
  if (item.stages) {
    expect(body.updates?.['targetStages'] ?? [], `${label}:targetStages`).toEqual(
      item.accept ? [...item.stages] : [],
    );
  }
};

test('Round-92 checkedAnswer and live HTTP enforce so-many, so-that, numeric modifiers, and temporal ordinals', async () => {
  for (const mode of ['default', 'interview'] as const) {
    for (const item of cases) {
      const updates = {
        ...allFields(item.claim),
        ...(item.stages ? { targetStages: item.stages } : {}),
      };
      const checked = StudioChat.checkedAnswer(unitPrompt, mockReply(item.claim, updates).json, {
        mode,
        message: item.source,
        turns: [],
        jobs: [],
        details: [],
      });
      assertAnswer(checked as ChatAnswerBody, item, `checked:${mode}:${item.id}`);
      const model = Model2.fakeModel();
      model.answer(mockReply(item.claim, updates));
      const res = await runChat(
        model.layer,
        Effect.gen(function* () {
          const db = yield* Database2.Database;
          yield* addRoleServer.run(
            { id: 'r1', employer: 'Quill', title: 'Engineer', start: '2022-01', at },
            { db, actor: Actor.testActor },
          );
          yield* addProjectServer.run(
            { id: 'p1', roleId: 'r1', name: 'Margin', at },
            { db, actor: Actor.testActor },
          );
          yield* addFactServer.run(
            { id: 'f1', projectId: 'p1', text: 'Tracked latency and stage fit.', at },
            { db, actor: Actor.testActor },
          );
          return yield* postStudio({
            mode,
            message: item.source,
            turns: [],
            jobs: [],
            details: [],
          });
        }),
      );
      expect(res.status, `http:${mode}:${item.id}`).toBe(200);
      assertAnswer(res.body, item, `http:${mode}:${item.id}`);
    }
  }
});
