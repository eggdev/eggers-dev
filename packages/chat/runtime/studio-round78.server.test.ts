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

const acmeBeta = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

type ChatCase = {
  readonly id: string;
  readonly source: string;
  readonly claim: string;
  readonly accept: boolean;
  readonly stages?: ReadonlyArray<string>;
};

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'live-on-site-full-time',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live on site full time.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-hyphenated-on-site-full-time',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live on-site full-time.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-twenty-one-u2011',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live about twenty\u2011one miles away.',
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
    id: 'paren-from-beta',
    source: acmeBeta,
    claim: 'My team (the team from Beta) and I cut latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-inside-beta',
    source: acmeBeta,
    claim: 'My team (the team inside Beta) and I cut latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-from-acme',
    source: acmeBeta,
    claim: 'My team (the team from Acme) and I cut latency to 28 ms.',
    accept: true,
  },
  {
    id: 'motion-value-exceeding',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to a value exceeding 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-value-of-over',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to a value of over 28 ms.',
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
      item.accept ? item.stages : [],
    );
  }
};

test('Round-78 checkedAnswer and live HTTP enforce polarity, paren scopes, and motion bounds', async () => {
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

test('Round-78 chat shared large extraTail stays fast and accurate with interned dedup IDs', () => {
  const n = 1000;
  const vals = globalThis.Array.from({ length: n }, (_x, i) => `${6000 + i} ms`).join(' ');
  const shared = globalThis.Array.from({ length: n }, (_x, i) => `tailstem${i}`).join(', ');
  const src = `Latency ${vals}, ${shared}.`;
  const candNoExtra = globalThis.Array.from(
    { length: n },
    (_x, i) => `Latency ${6000 + i} ms.`,
  ).join(' ');
  const candWithExtra = globalThis.Array.from(
    { length: n },
    (_x, i) => `Latency ${6000 + i} ms, tailstem${i}.`,
  ).join(' ');
  const candSharedExtra = `Latency ${vals}, ${shared}.`;
  const candBad = `Latency ${6000 + n + 99} ms, tailstem0.`;
  expect(StudioMetricGrounding.hasChatMetricMismatch(candNoExtra, [src])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candWithExtra, [src])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candSharedExtra, [src])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(candBad, [src])).toBe(true);
});
