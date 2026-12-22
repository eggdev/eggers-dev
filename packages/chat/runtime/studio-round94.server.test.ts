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
  readonly acceptStages?: boolean;
};

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'neg-swap-red-tp',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not reduce throughput.',
    accept: false,
  },
  {
    id: 'neg-swap-inc-lat',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not increase latency.',
    accept: false,
  },
  {
    id: 'neg-keep-red-lat',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not reduce latency.',
    accept: true,
  },
  {
    id: 'res-reached-high',
    source: 'Latency never reached levels so high requests failed.',
    claim: 'Requests failed.',
    accept: false,
  },
  {
    id: 'res-rocketed-high',
    source: 'Latency never rocketed so high requests failed.',
    claim: 'Requests failed.',
    accept: false,
  },
  {
    id: 'so-many-spike',
    source: 'Latency did not spike so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-many-crash-inanim',
    source: 'The servers did not crash so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-many-fail-inanim',
    source: 'The deployment did not fail so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-many-we-crash',
    source: 'We never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'startup-monday-keep-early',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live overseas starting the first startup Monday.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'avoid-starting-startup',
    source: 'I prefer early-stage companies, and I avoid starting a startup.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
    acceptStages: false,
  },
  {
    id: 'standalone-startup-monday',
    source:
      'I avoid all companies with no exceptions and live overseas starting the first startup Monday.',
    claim: 'I prefer early-stage companies.',
    accept: false,
    stages: ['early'],
  },
  {
    id: 'or-even-spike',
    source: 'Latency did not rise or even spike so 2 engineers reduced latency.',
    claim: 'Reduce latency.',
    accept: true,
  },
  {
    id: 'not-only-reduce-lat',
    source: 'We not only reduced latency but also increased throughput.',
    claim: 'Reduce latency.',
    accept: true,
  },
  {
    id: 'dur-pay-cycles',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two pay cycles.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'dur-billing-periods',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two billing periods.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'dur-monthly-billing',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live overseas two monthly billing cycles.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  ...['hdfs', 'nodejs', 'rdbms', 'cors'].map((tech): ChatCase => ({
    id: `bound-${tech}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 ${tech} dropped connections.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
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
    const keepStages = item.acceptStages ?? item.accept;
    expect(body.updates?.['targetStages'] ?? [], `${label}:targetStages`).toEqual(
      keepStages ? [...item.stages] : [],
    );
  }
};

test('Round-94 checkedAnswer and live HTTP enforce negated swaps, startup Monday early stage, not-only, durations, and tech acronyms', async () => {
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
