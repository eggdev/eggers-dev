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
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...allFields(c), ...extra }] as const;

test('Round-71 chat grounding fixes VP heads, paren scopes, semi-modals, and O(N) tail chains', async () => {
  const repeated = `I reduced latency to 46 ms${' 46 ms'.repeat(4367)}${', my team'.repeat(4367)}.`;
  const tRep = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(repeated, [repeated])).toBe(false);
  expect(performance.now() - tRep).toBeLessThan(150);

  const tags = globalThis.Array.from({ length: 2000 }, (_, i) => `, tag${i}`).join('');
  const distinct = `I reduced latency to 46 ms${' 46 ms'.repeat(2000)}${tags}.`;
  const tDist = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(distinct, [distinct])).toBe(false);
  expect(performance.now() - tDist).toBeLessThan(150);

  const tSingle = performance.now();
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('I reduced latency to 46 ms.', [
      `I reduced latency to 46 ms${', my team'.repeat(7278)}.`,
    ]),
  ).toBe(false);
  expect(performance.now() - tSingle).toBeLessThan(100);

  const rejectAll = [
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and automate workflows.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions and debug pipelines.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBeta, 'Across 6 regions (at Beta Cloud!) my team and I cut tail p99 latency to 28 ms.'),
    rj(acmeBeta, 'Across 6 regions(! ?)my team and I cut tail p99 latency to 28 ms.'),
    rj(
      `${base} Track API latency — has to stay below 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is being kept below 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — needs to stay below 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and live coding interviews.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions and leave policies.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(acmeBeta, 'Across 6 regions (at Beta Cloud!) my team and I reduced latency to 46 ms.'),
    rj(acmeBeta, 'I cut tail p99 latency to 28 ms at Acme Cloud (vs 46 ms at Beta Cloud).'),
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

  const teamMsg = `I reduced latency to 46 ms${' 46 ms'.repeat(200)}${', my team'.repeat(200)}.`;
  const httpReqs = [
    ...rejectAll.flatMap(([msg, claim, updates]) => [
      { mode: 'default' as const, msg, claim, updates },
      { mode: 'interview' as const, msg, claim, updates },
    ]),
    ...allowAll.flatMap(([msg, claim, updates]) => [
      { mode: 'default' as const, msg, claim, updates },
      { mode: 'interview' as const, msg, claim, updates },
    ]),
    { mode: 'default' as const, msg: teamMsg, claim: 'I reduced latency to 46 ms.', updates: {} },
    { mode: 'interview' as const, msg: teamMsg, claim: 'I reduced latency to 46 ms.', updates: {} },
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
        const t0 = performance.now();
        const res = yield* postStudio({
          mode: item.mode,
          message: item.msg,
          turns: [],
          jobs: [],
          details: [],
        });
        out.push({ res, ms: performance.now() - t0 });
      }
      return out;
    }),
  );
  const rejectCount = rejectAll.length * 2;
  for (const { res } of responses.slice(0, rejectCount)) {
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: 'Understood.', add: [], correct: [], job: null });
  }
  const allowEnd = rejectCount + allowAll.length * 2;
  for (const [idx, { res }] of responses.slice(rejectCount, allowEnd).entries()) {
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
  for (const { res, ms } of responses.slice(allowEnd)) {
    expect(res.status).toBe(200);
    expect(ms).toBeLessThan(80);
  }
});
