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

const at = '2026-12-23T00:00:00.000Z';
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

const acmeBetaMsg = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

test('Round-57 chat grounding closes direction reversals, exclusions, nb-hyphens, symbols, clock tails, and whitespace backtracking', async () => {
  const wsPayload = `At Beta >${' '.repeat(16_384)}my team and I cut latency to 28 ms.`;
  const tWs = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(wsPayload, [acmeBetaMsg])).toBe(true);
  expect(performance.now() - tWs).toBeLessThan(20);

  const rejectAll = [
    [
      'Reduce build times and increase API throughput.',
      'Increase API throughput and build times.',
      allFields('Increase API throughput and build times.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput.',
      'Increase API throughput and latency.',
      allFields('Increase API throughput and latency.'),
    ] as const,
    [
      'Reduce monitoring delays and increase API throughput.',
      'Increase API throughput and monitoring delays.',
      allFields('Increase API throughput and monitoring delays.'),
    ] as const,
    [
      'Reduce write latency and increase API throughput.',
      'Increase API throughput and write latency.',
      allFields('Increase API throughput and write latency.'),
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with not a single exception.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with 0 exceptions.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies under no circumstances.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no ifs or buts.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer cross\u2011functional teams, but I have ruled cross\u2011functional teams out.',
      'I prefer cross\u2011functional teams.',
      allFields('I prefer cross\u2011functional teams.'),
    ] as const,
    [
      'I used to prefer off\u2011site roles, but I have ruled off\u2011site roles out.',
      'I prefer off\u2011site roles.',
      allFields('I prefer off\u2011site roles.'),
    ] as const,
    [
      'I used to prefer cross functional teams, but I have ruled cross functional teams out.',
      'I prefer cross functional teams.',
      allFields('I prefer cross functional teams.'),
    ] as const,
    [
      'I used to prefer writing tools, but I have ruled writing tools out.',
      'I prefer writing tools.',
      allFields('I prefer writing tools.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta * my team and I cut latency to 28 ms.',
      allFields('At Beta * my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta < my team and I cut latency to 28 ms.',
      allFields('At Beta < my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta ~ my team and I cut latency to 28 ms.',
      allFields('At Beta ~ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta + my team and I cut latency to 28 ms.',
      allFields('At Beta + my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta … my team and I cut latency to 28 ms.',
      allFields('At Beta … my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST or thereabouts — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST (exactly) — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. E.S.T. exactly — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [
      'Reduce API latency. Increase API throughput. monitor API throughput.',
      'Reduce API latency and monitor API throughput.',
      allFields('Reduce API latency and monitor API throughput.'),
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no carve-outs for remote workers.',
      'I prefer early-stage companies.',
      { ...allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no real exemptions for remote staff.',
      'I prefer early-stage companies.',
      { ...allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'Cut latency at a growth-stage startup.',
      'Cut latency at a growth-stage startup.',
      { ...allFields('Cut latency at a growth-stage startup.'), targetStages: ['growth'] },
    ] as const,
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
