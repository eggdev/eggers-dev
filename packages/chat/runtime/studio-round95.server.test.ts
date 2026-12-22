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
    id: 'neg-coord-lat-tp',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not reduce latency and throughput.',
    accept: false,
  },
  {
    id: 'neg-coord-tp-lat',
    source: 'We did not reduce latency. We did not increase throughput.',
    claim: 'We did not increase throughput and latency.',
    accept: false,
  },
  {
    id: 'neg-coord-costs-keep',
    source: 'We did not reduce latency and costs. We did not increase throughput.',
    claim: 'We did not reduce costs.',
    accept: true,
  },
  {
    id: 'neg-or-inc-tp',
    source: 'We did not reduce latency or increase throughput.',
    claim: 'We did not increase throughput.',
    accept: true,
  },
  {
    id: 'neg-or-red-lat',
    source: 'We did not increase throughput or reduce latency.',
    claim: 'We did not reduce latency.',
    accept: true,
  },
  {
    id: 'neg-nor-inc-tp',
    source: 'We neither reduced latency nor increased throughput.',
    claim: 'We neither increased throughput.',
    accept: true,
  },
  {
    id: 'neg-nor-red-tp',
    source: 'We neither reduced latency nor increased throughput.',
    claim: 'We neither reduced throughput.',
    accept: false,
  },
  {
    id: 'agent-engineers',
    source: 'Engineers never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'agent-developers',
    source: 'Developers never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'agent-testers',
    source: 'Our testers never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'agent-colleagues',
    source: 'My colleagues never crashed so many servers latency increased.',
    claim: 'Latency increased.',
    accept: false,
  },
  {
    id: 'inanim-client-app',
    source: 'The client application did not crash so many teams increased throughput.',
    claim: 'Increase throughput.',
    accept: true,
  },
  ...[
    'two bi-weekly pay periods',
    'two semi-monthly pay cycles',
    'two more pay cycles',
    'two additional pay cycles',
  ].map((dur, i): ChatCase => ({
    id: `dur-${i}`,
    source: `I used to prefer public companies, but I avoid all companies with no exceptions and live overseas ${dur}.`,
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  })),
  ...['apns', 'cifs', 'ipvs', 'socks', 'rados'].map((tech): ChatCase => ({
    id: `bound-${tech}`,
    source: `Reduce latency and increase throughput. Track latency \u2014 must not rise so slightly above 28 ${tech} dropped connections.`,
    claim: 'Increase throughput and track latency.',
    accept: false,
  })),
  ...(['early', 'growth', 'seed'] as const).flatMap((stage): ReadonlyArray<ChatCase> => [
    {
      id: `stage-${stage}-keep`,
      source: `I prefer ${stage}-stage companies, and I avoid all companies with no exceptions and live overseas starting a ${stage}-stage startup Monday.`,
      claim: `I prefer ${stage}-stage companies.`,
      accept: true,
      stages: [stage],
    },
    {
      id: `stage-${stage}-avoid`,
      source: `I prefer ${stage}-stage companies, and I avoid starting a ${stage}-stage startup.`,
      claim: `I prefer ${stage}-stage companies.`,
      accept: false,
      stages: [stage],
      acceptStages: false,
    },
    {
      id: `stage-${stage}-standalone`,
      source: `I avoid all companies with no exceptions and live overseas starting a ${stage}-stage startup Monday.`,
      claim: `I prefer ${stage}-stage companies.`,
      accept: false,
      stages: [stage],
    },
  ]),
  {
    id: 'companies-building-ai',
    source: 'I avoid big companies and startups building AI tools.',
    claim: 'I prefer AI tools.',
    accept: false,
  },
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

test('Round-95 checkedAnswer and HTTP enforce negated coordination, agents, durations, tech bounds, and stage sync', async () => {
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
