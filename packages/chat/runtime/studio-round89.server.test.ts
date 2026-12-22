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
    id: 'so-consistently',
    source: 'Reduce latency so consistently more than 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-easily',
    source: 'Reduce latency so easily more than 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'so-suddenly',
    source: 'Reduce latency so suddenly more than 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  {
    id: 'dropped-so-consistently',
    source: 'Latency dropped so consistently more than 2 throughput paths increased.',
    claim: 'Increase throughput.',
    accept: true,
  },
  ...[
    'must not rise to or so even slightly above 28 ms',
    'must not rise to or so just above 28 ms',
    'must not rise to or so only slightly above 28 ms',
    'must not rise to or so very nearly reach 28 ms',
    'must not rise to or so much as exceed 28 ms',
    'must not rise to or so much as to exceed 28 ms',
    'must not rise to or so frequently exceed 28 ms',
    'must not rise to or so repeatedly breach 28 ms',
    'must not rise as much as 28 ms',
    'must not rise so high as to exceed 28 ms',
  ].map((clause, i): ChatCase => ({
    id: `so-bound-${i}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 ${clause}.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
  ...[
    'starting the fifth of April',
    'starting the day after tomorrow',
    'starting 2027-04-15',
    'starting 04/15/2027',
    'starting 2027.04.15',
    'starting the following week',
    'spread out across three cities',
    'spread out among three cities',
    'split up between Lisbon and Tokyo',
    'broken down into two trips',
  ].map((tail, i): ChatCase => ({
    id: `dur-part-${i}`,
    source: `I used to prefer public companies, but I avoid all companies with no exceptions and live overseas six months ${tail}.`,
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  })),
  ...[
    'live overseas starting companies',
    'live overseas starting the other ventures',
    'live overseas starting the single venture',
  ].map((tail, i): ChatCase => ({
    id: `np-control-${i}`,
    source: `I prefer early-stage companies, and I avoid all companies with no exceptions and ${tail}.`,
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

test('Round-89 checkedAnswer and live HTTP enforce causal so, threshold bounds, and date/particle exclusions', async () => {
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
