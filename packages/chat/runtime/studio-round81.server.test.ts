import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as StudioChat from '@repo/chat/service/studio-chat';
import * as StudioMetricHash from '@repo/chat/service/studio-metric-hash';
import * as StudioMetricIndex from '@repo/chat/service/studio-metric-index';
import type { GroupedChatOccurrence } from '@repo/chat/service/studio-metric-tails';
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
    id: 'live-abroad-half-each-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad half of each year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-every-two-months',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad every two months.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-every-three-weeks',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad every three weeks.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-part-each-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad part of each year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-abroad-six-months-annually',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live abroad six months annually.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-off-grid-half-each-year',
    source:
      'I used to prefer public companies, but I avoid all companies with no exceptions and live off-grid half of each year.',
    claim: 'I prefer public companies.',
    accept: false,
    stages: ['public'],
  },
  {
    id: 'live-remotely-hosted-demos',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live remotely hosted demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'live-on-site-weekly-demos',
    source:
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live on-site weekly demos.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stages: ['early'],
  },
  {
    id: 'motion-to-or-slightly-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or slightly above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-to-or-just-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or just above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-to-or-well-above',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or well above 28 ms.',
    claim: 'Increase throughput and track latency.',
    accept: false,
  },
  {
    id: 'motion-to-or-even-higher-than',
    source:
      'Reduce latency and increase throughput. Track latency \u2014 must not rise to or even higher than 28 ms.',
    claim: 'Increase throughput and track latency.',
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
    expect(body.updates?.['targetStages'] ?? [], `${label}:targetStages`).toEqual(
      item.accept ? [...item.stages] : [],
    );
  }
};

test('Round-81 checkedAnswer and live HTTP enforce live durations, NPs, and adverbial bounds', async () => {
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

test('Round-81 chat stemFreq and countCache stay exact for overlapping own and extra stems', () => {
  const extraTail = new Set(globalThis.Array.from({ length: 65 }, (_x, i) => `tail${i}`));
  const overlap = 'tail0';
  const makeOcc = (i: number): GroupedChatOccurrence => ({
    digits: String(1000 + i),
    plus: false,
    rel: '',
    aliasPairs: [],
    nounPairs: [],
    subjectStems: new Set([overlap]),
    tailStems: new Set(),
    extraTail,
    groupId: 0,
  });
  const occs = globalThis.Array.from({ length: 65 }, (_x, i) => makeOcc(i));
  const hashState = StudioMetricHash.createChatExactHashState();
  const scope = StudioMetricIndex.collectChatCandStemScope(occs);
  const index = StudioMetricIndex.indexUniqueChatSources(occs, scope, hashState);
  expect(index.stemFreq.get(overlap)).toBe(65);
  const cand = {
    digits: '1000',
    plus: false,
    rel: '',
    aliasPairs: [],
    nounPairs: [],
    subjectStems: new Set([overlap]),
    tailStems: new Set<string>(),
    groupId: 0,
  };
  const info = StudioMetricHash.chatCandMatchInfoOf(
    cand,
    scope.candAllStems,
    hashState,
    StudioMetricHash.createChatCandMatchCache(),
  );
  const bucket = StudioMetricHash.bucketForChatCandidate(
    cand,
    info,
    scope.candAllStems,
    index,
    new Map(),
  );
  expect(bucket.length).toBe(1);
  expect(index.countCache.get(`1000\0${overlap}`)).toBe(1);
});
