import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as StudioChat from '@repo/chat/service/studio-chat';
import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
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
    id: 'live-off-grid-year-round',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live off-grid year round.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-most-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad most of the year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-here-all-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live here all year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-on-site-demos-keep',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'paren-beta-group',
    source: 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta Group.',
    claim: 'My team (the team from Beta Group) and I cut latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-beta-systems',
    source: 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta Systems.',
    claim: 'My team (the team from Beta Systems) and I cut latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-acme-keep',
    source: 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta Group.',
    claim: 'My team (the team from Acme) and I cut latency to 28 ms.',
    accept: true,
  },
  {
    id: 'motion-or-exceed',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or exceed 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-max-of',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to a maximum of 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-would-exceed',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to a value that would exceed 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-neutral-keep',
    source: 'Reduce latency. Increase throughput and track latency.',
    claim: 'Increase throughput and track latency.',
    accept: true,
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
    expect(body.updates?.['targetStages'] ?? [], `${label}:targetStages`).toEqual(
      item.accept ? [...item.stages] : [],
    );
  }
};

test('Round-79 checkedAnswer and live HTTP enforce live durations, employer names, and bounds', async () => {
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

test('Round-79 chat shared extraTail candWithExtra and two-group sources stay fast and accurate', () => {
  const n = 1000;
  const vals = globalThis.Array.from({ length: n }, (_x, i) => `${6000 + i} ms`).join(' ');
  const shared = globalThis.Array.from({ length: n }, (_x, i) => `tailstem${i}`).join(', ');
  const src1 = `Latency ${vals}, ${shared}.`;
  const src2 = `Throughput ${vals}, ${shared}.`;
  const candWithExtra = globalThis.Array.from(
    { length: n },
    (_x, i) => `Latency ${6000 + i} ms, tailstem${i}.`,
  ).join(' ');
  const candBad = `Latency ${6000 + n + 99} ms, tailstem0.`;
  expect(StudioMetricGrounding.hasChatMetricMismatch(candWithExtra, [src1])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candWithExtra, [src1, src2])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candBad, [src1, src2])).toBe(true);
});
