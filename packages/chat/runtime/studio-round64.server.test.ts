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

const at = '2026-12-30T00:00:00.000Z';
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
const acmeBeta = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';
const base = 'Reduce API latency and increase API throughput.';
const rj = (m: string, c: string, extra: globalThis.Record<string, unknown> = {}) =>
  [m, c, { ...allFields(c), ...extra }] as const;

test('Round-64 chat grounding closes approx bounds, currency signs, exclusions, operators, labels, and O(N) pruning', async () => {
  const rejectAll = [
    rj('Latency is not more than about 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency is not more than about 28 ms at Acme.', 'Latency is about 28 ms at Acme.'),
    rj(
      'Latency is not more than about 28 ms at Acme.',
      'Latency is not less than about 28 ms at Acme.',
    ),
    rj(
      'Latency is not less than approximately 28 ms at Acme.',
      'Latency is less than about 28 ms at Acme.',
    ),
    rj('Latency is greater than or equal to 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency exceeds 28 ms at Acme.', 'Latency = 28 ms at Acme.'),
    rj("Latency doesn't exceed 28 ms at Acme.", 'Latency 28 ms at Acme.'),
    rj('Latency is less than or equal to about 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency is greater than or equal to roughly 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Latency is approximately equal to 28 ms at Acme.', 'Latency is 28 ms at Acme.'),
    rj('Latency is estimated at 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency greater than: 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Margin ≤−$ 12 at Acme.', 'Margin ≥−$ 12 at Acme.'),
    rj('Margin ≤− $ 12 at Acme.', 'Margin ≥− $ 12 at Acme.'),
    rj('Margin ≤−$\u00A012 at Acme.', 'Margin ≥−$\u00A012 at Acme.'),
    rj('Margin ≤−€ 12 at Acme.', 'Margin ≥−€ 12 at Acme.'),
    rj('Margin ≳−12% at Acme.', 'Margin ≥−12% at Acme.'),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions ever allowed.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions whatsoever allowed.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions to be made.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions to be ever made.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      'I used to prefer public companies, but I avoid all companies without any exceptions being made.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(acmeBeta, 'At Beta?!=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta?!==my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta@!=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta!==!my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta!@==my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta===!my team and I cut latency to 28 ms.'),
    rj(`${base} Track API latency — : ≲ 28 ms.`, 'Increase API throughput and track API latency.'),
    rj(
      `${base} Track API latency — approx. 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — plus or minus 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — plus-minus 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — plus/minus 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
    rj(
      `${base} Track API latency — is greater than or equal to 28 ms.`,
      'Increase API throughput and track API latency.',
    ),
  ];
  const allowAll = [
    rj('Latency is not more than about 28 ms at Acme.', 'Latency <= ~ 28 ms at Acme.'),
    rj("Latency doesn't exceed 28 ms at Acme.", 'Latency <= 28 ms at Acme.'),
    rj('Latency is greater than or equal to 28 ms at Acme.', 'Latency >= 28 ms at Acme.'),
    rj('Latency exceeds 28 ms at Acme.', 'Latency > 28 ms at Acme.'),
    rj('Latency is approximately equal to 28 ms at Acme.', 'Latency ≈ 28 ms at Acme.'),
    rj('Margin ≤−$ 12 at Acme.', 'Margin <= -$12 at Acme.'),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed for caregivers.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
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

  let extra = '';
  for (let i = 0; extra.length < 32_768; i += 1) {
    extra += `Latency 1 ms, ${10_000 + i} ms. Latency 2 ms, ${20_000 + i} ms. `;
  }
  const t0 = performance.now();
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency 1 ms, 2 ms.', [extra.slice(0, 32_768)]),
  ).toBe(true);
  expect(performance.now() - t0).toBeLessThan(120);
});
