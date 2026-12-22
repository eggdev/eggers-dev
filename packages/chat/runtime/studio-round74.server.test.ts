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
const acmeBetaAnd =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const acmeBetaWhile =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, while I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const acmeBetaUsAnd =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';
const acmeBetaUsWhile =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, while I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...allFields(c), ...extra }] as const;
const makeTagged = (prefix: string, n: number) =>
  `Latency 46 ms, platform. ${globalThis.Array.from({ length: n }, (_, i) => `Latency 46 ms, platform, ${prefix}${i}. `).join('')}`;
const makeMultiTagged = (n: number) =>
  globalThis.Array.from(
    { length: n },
    (_, i) => `Latency 46 ms and throughput 12 rps, platform, tag${i}.`,
  ).join(' ');

test('Round-74 chat grounding enforces VP/NP, coord scopes, extended negations, and linear tagged self-comparisons', async () => {
  const tagged = makeTagged('tag', 800);
  const t0 = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(tagged, [tagged])).toBe(false);
  expect(performance.now() - t0).toBeLessThan(150);

  const multi = makeMultiTagged(800);
  const t1 = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(multi, [multi])).toBe(false);
  expect(performance.now() - t1).toBeLessThan(200);

  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and live rent-free.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and live just outside town.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and build monitoring tools.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBetaAnd, 'My team (Beta Cloud) and I cut tail p99 latency to 28 ms.'),
    rj(acmeBetaWhile, 'My team (Beta Cloud) and I cut tail p99 latency to 28 ms.'),
    rj(
      acmeBetaAnd,
      'At Beta Cloud (on the build team), my team and I cut tail p99 latency to 28 ms.',
    ),
    rj(acmeBetaUsAnd, 'My team at Beta Cloud (in US) and I cut tail p99 latency to 28 ms.'),
    rj(acmeBetaUsWhile, 'My team at Beta Cloud (in US) and I cut tail p99 latency to 28 ms.'),
    rj(
      `${base} Track API latency — will have been required to not go above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to not rise above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — must not rise above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — must not climb above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to not be allowed above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to never cross 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is required to not go much above 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live weekly demos.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and design workshops.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and run books.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(acmeBetaAnd, 'At Beta Cloud (on the build team), my team and I reduced latency to 46 ms.'),
    rj(acmeBetaWhile, 'At Beta Cloud (on the build team), my team and I reduced latency to 46 ms.'),
    rj(acmeBetaAnd, 'My team (Beta Cloud) and I reduced latency to 46 ms.'),
    rj(acmeBetaUsAnd, 'My team at Beta Cloud (in US) and I reduced latency to 46 ms.'),
  ];

  for (const [msg, claim, updates] of rejectAll) {
    for (const mode of ['default', 'interview'] as const) {
      const checked = StudioChat.checkedAnswer(unitPrompt, mockReply(claim, updates).json, {
        mode,
        message: msg,
        turns: [],
        jobs: [],
        details: [],
      });
      expect(checked.add).toEqual([]);
      expect(checked.correct).toEqual([]);
      expect(checked.updates).toBeUndefined();
    }
  }
  for (const [msg, claim, updates] of allowAll) {
    for (const mode of ['default', 'interview'] as const) {
      const checked = StudioChat.checkedAnswer(unitPrompt, mockReply(claim, updates).json, {
        mode,
        message: msg,
        turns: [],
        jobs: [],
        details: [],
      });
      expect(checked.add).toHaveLength(1);
      expect(checked.correct).toHaveLength(1);
      expect(checked.updates).toEqual(updates);
    }
  }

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
