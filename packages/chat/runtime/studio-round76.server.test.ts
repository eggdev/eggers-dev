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

const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const acmeBetaUs =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';

const makeSubsetGrid = (m: number) =>
  globalThis.Array.from({ length: m }, (_d, d) =>
    globalThis.Array.from(
      { length: m },
      (_s, s) => `Latency ${6000 + d} ms, platform, set${s}.`,
    ).join(' '),
  ).join(' ');
const makeRangeGrid = (m: number) =>
  globalThis.Array.from({ length: m }, (_d, d) =>
    globalThis.Array.from(
      { length: m },
      (_s, s) => `Latency from ${6000 + d} ms to 46 ms, platform, set${s}.`,
    ).join(' '),
  ).join(' ');

test('Round-76 chat enforces compound reversals, lifestyle continuations, employer parens, motion bounds, and grid scaling', async () => {
  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions and live wherever I want.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions and live whenever I can.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions and live however I like.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions and live two hundred miles away.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      acmeBeta,
      'My team (the Beta Cloud team) and I cut tail p99 latency to 28 ms.',
      allFields('My team (the Beta Cloud team) and I cut tail p99 latency to 28 ms.'),
    ],
    [
      acmeBeta,
      'My team (Beta Cloud release team) and I cut tail p99 latency to 28 ms.',
      allFields('My team (Beta Cloud release team) and I cut tail p99 latency to 28 ms.'),
    ],
    [
      acmeBetaUs,
      'My team (US, the Beta Cloud team) and I cut tail p99 latency to 28 ms.',
      allFields('My team (US, the Beta Cloud team) and I cut tail p99 latency to 28 ms.'),
    ],
    [
      'Reduce API latency and increase API throughput. Track API latency — must not rise to more than 28 ms.',
      'Increase API throughput and track API latency.',
      allFields('Increase API throughput and track API latency.'),
    ],
    [
      'Reduce API latency and increase API throughput. Track API latency — must not head above 28 ms.',
      'Increase API throughput and track API latency.',
      allFields('Increase API throughput and track API latency.'),
    ],
    [
      'I prefer remote work, but I avoid on site interviews.',
      'I prefer on-site interviews.',
      allFields('I prefer on-site interviews.'),
    ],
    [
      'I prefer remote work, but I avoid in office roles.',
      'I prefer in-office roles.',
      allFields('I prefer in-office roles.'),
    ],
    [
      'Increase API throughput and reduce API latency. Track API throughput — must not fall to less than 28 rps.',
      'Reduce API latency and track API throughput.',
      allFields('Reduce API latency and track API throughput.'),
    ],
  ];
  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'I avoid early stage companies.',
      'I avoid early-stage companies.',
      allFields('I avoid early-stage companies.'),
    ],
    ['I avoid full time roles.', 'I avoid full-time roles.', allFields('I avoid full-time roles.')],
    [
      'I avoid long term contracts.',
      'I avoid long-term contracts.',
      allFields('I avoid long-term contracts.'),
    ],
    [
      'I avoid on site interviews.',
      'I avoid on-site interviews.',
      allFields('I avoid on-site interviews.'),
    ],
    ['I avoid in office roles.', 'I avoid in-office roles.', allFields('I avoid in-office roles.')],
    [
      'I avoid high pressure jobs.',
      'I avoid high-pressure jobs.',
      allFields('I avoid high-pressure jobs.'),
    ],
    [
      'I avoid late stage companies.',
      'I avoid late-stage companies.',
      allFields('I avoid late-stage companies.'),
    ],
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live remotely\u2011proctored exams.',
      'I prefer early-stage companies.',
      { ...allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ],
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions and build and release logs.',
      'I prefer early-stage companies.',
      { ...allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ],
    [
      acmeBeta,
      'My team (on the Beta Cloud team) and I reduced latency to 46 ms.',
      allFields('My team (on the Beta Cloud team) and I reduced latency to 46 ms.'),
    ],
    [
      acmeBetaUs,
      'My team (US, on the Beta Cloud team) and I reduced latency to 46 ms.',
      allFields('My team (US, on the Beta Cloud team) and I reduced latency to 46 ms.'),
    ],
  ];
  for (const [msg, claim, updates] of rejectAll) {
    for (const mode of ['default', 'interview'] as const) {
      const res = StudioChat.checkedAnswer(unitPrompt, mockReply(claim, updates).json, {
        mode,
        message: msg,
        turns: [],
        jobs: [],
        details: [],
      });
      expect(res.add).toEqual([]);
      expect(res.correct).toEqual([]);
      expect(res.updates).toBeUndefined();
    }
  }
  for (const [msg, claim, updates] of allowAll) {
    for (const mode of ['default', 'interview'] as const) {
      const res = StudioChat.checkedAnswer(unitPrompt, mockReply(claim, updates).json, {
        mode,
        message: msg,
        turns: [],
        jobs: [],
        details: [],
      });
      expect(res.add).toHaveLength(1);
      expect(res.correct).toHaveLength(1);
      expect(res.updates).toEqual(updates);
    }
  }

  const cand = globalThis.Array.from(
    { length: 40 },
    (_d, d) => `Latency ${6000 + d} ms, platform.`,
  ).join(' ');
  expect(StudioMetricGrounding.hasChatMetricMismatch(cand, [makeSubsetGrid(40)])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(cand, [makeRangeGrid(40)])).toBe(false);

  const httpReqs = [
    ...rejectAll.flatMap(([msg, claim, updates]) => [
      { mode: 'default' as const, msg, claim, updates },
      { mode: 'interview' as const, msg, claim, updates },
    ]),
    ...allowAll.flatMap(([msg, claim, updates]) => [
      { mode: 'default' as const, msg, claim, updates },
      { mode: 'interview' as const, msg, claim, updates },
    ]),
  ];
  const model = Model2.fakeModel();
  model.answer(...httpReqs.map((r) => mockReply(r.claim, r.updates)));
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
        { id: 'f1', projectId: 'p1', text: 'Tracked latency and stage fit.', at },
        ctx,
      );
      const out = [];
      for (const item of httpReqs) {
        out.push(
          yield* postStudio({
            mode: item.mode,
            message: item.msg,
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
    const req = httpReqs[rejectCount + idx];
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      reply: 'Understood.',
      add: [{ projectId: 'p1', projectName: 'Margin', text: req?.claim }],
      correct: [
        {
          factId: 'f1',
          projectName: 'Margin',
          before: 'Tracked latency and stage fit.',
          text: req?.claim,
        },
      ],
      job: null,
      updates: req?.updates,
    });
  }
});
