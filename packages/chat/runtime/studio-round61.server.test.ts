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

const at = '2026-12-27T00:00:00.000Z';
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

test('Round-61 chat grounding enforces label veto, morphology verbs, exclusions, tz parens, rel ops, and compound ops', async () => {
  const rejectAll = [
    [
      'Reduce API latency and increase API throughput. Backend API latency — 28 ms.',
      'Increase API throughput and backend API latency.',
      allFields('Increase API throughput and backend API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Private API latency.',
      'Increase API throughput and private API latency.',
      allFields('Increase API throughput and private API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track API latency — 28 ms.',
      'Increase API throughput and track API latency.',
      allFields('Increase API throughput and track API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Enterprise API latency.',
      'Increase API throughput and enterprise API latency.',
      allFields('Increase API throughput and enterprise API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Size API latency.',
      'Increase API throughput and size API latency.',
      allFields('Increase API throughput and size API latency.'),
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any time under any circumstances.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I avoid all companies with no exceptions to the rule at any time.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not, as of Jan. 1 at 5:00 p.m. (EST), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as of Jan. 1 at 5:00 p.m. (EST) (exactly), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as of Jan. 1 at 5:00 p.m. (UTC-5), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'Latency ≤ 28 ms at Acme.',
      'Latency ≥ 28 ms at Acme.',
      allFields('Latency ≥ 28 ms at Acme.'),
    ] as const,
    [
      'Latency <= 28 ms at Acme.',
      'Latency >= 28 ms at Acme.',
      allFields('Latency >= 28 ms at Acme.'),
    ] as const,
    [
      'Latency < 28 ms at Acme.',
      'Latency > 28 ms at Acme.',
      allFields('Latency > 28 ms at Acme.'),
    ] as const,
    [
      'Latency = 28 ms at Acme.',
      'Latency != 28 ms at Acme.',
      allFields('Latency != 28 ms at Acme.'),
    ] as const,
    [
      'Latency ≠ 28 ms at Acme.',
      'Latency 28 ms at Acme.',
      allFields('Latency 28 ms at Acme.'),
    ] as const,
    [
      'Margin ≤ -12% at Acme.',
      'Margin ≥ -12% at Acme.',
      allFields('Margin ≥ -12% at Acme.'),
    ] as const,
    [
      'Latency at most 28 ms at Acme.',
      'Latency under 28 ms at Acme.',
      allFields('Latency under 28 ms at Acme.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta%=my team and I cut latency to 28 ms.',
      allFields('At Beta%=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta?=my team and I cut latency to 28 ms.',
      allFields('At Beta?=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta??=my team and I cut latency to 28 ms.',
      allFields('At Beta??=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta<<=my team and I cut latency to 28 ms.',
      allFields('At Beta<<=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta**=my team and I cut latency to 28 ms.',
      allFields('At Beta**=my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta<>my team and I cut latency to 28 ms.',
      allFields('At Beta<>my team and I cut latency to 28 ms.'),
    ] as const,
    [
      acmeBetaMsg,
      'At Beta<=>my team and I cut latency to 28 ms.',
      allFields('At Beta<=>my team and I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [
      'Reduce API latency and increase API throughput. Track API throughput and visualize API latency.',
      'Increase API throughput and visualize API latency.',
      allFields('Increase API throughput and visualize API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track API throughput and quantify API latency.',
      'Increase API throughput and quantify API latency.',
      allFields('Increase API throughput and quantify API latency.'),
    ] as const,
    [
      'Reduce API latency and increase API throughput. Track API throughput and summarize API latency.',
      'Increase API throughput and summarize API latency.',
      allFields('Increase API throughput and summarize API latency.'),
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone on any type of medical leave.',
      'I prefer early-stage companies.',
      { ...allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any time zone.',
      'I prefer early-stage companies.',
      { ...allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any case of emergency.',
      'I prefer early-stage companies.',
      { ...allFields('I prefer early-stage companies.'), targetStages: ['early'] },
    ] as const,
    [
      'Latency ≤ 28 ms at Acme.',
      'Latency <= 28 ms at Acme.',
      allFields('Latency <= 28 ms at Acme.'),
    ] as const,
    [
      'Latency < 28 ms at Acme.',
      'Latency < 28 ms at Acme.',
      allFields('Latency < 28 ms at Acme.'),
    ] as const,
    [
      'Latency == 28 ms at Acme.',
      'Latency = 28 ms at Acme.',
      allFields('Latency = 28 ms at Acme.'),
    ] as const,
    [
      'Latency ~ 28 ms at Acme.',
      'Latency ≈ 28 ms at Acme.',
      allFields('Latency ≈ 28 ms at Acme.'),
    ] as const,
    [
      'Cut errors by 12% at Acme.',
      'Cut errors by 12% at Acme.',
      allFields('Cut errors by 12% at Acme.'),
    ] as const,
    [
      'Why?? Cut latency to 28 ms at Acme.',
      'Why?? Cut latency to 28 ms at Acme.',
      allFields('Why?? Cut latency to 28 ms at Acme.'),
    ] as const,
    [
      'Uptime<=99.9% at Acme.',
      'Uptime<=99.9% at Acme.',
      allFields('Uptime<=99.9% at Acme.'),
    ] as const,
    [
      'https://example.com?a=1&b=2 at Acme cut latency to 28 ms.',
      'https://example.com?a=1&b=2 at Acme cut latency to 28 ms.',
      allFields('https://example.com?a=1&b=2 at Acme cut latency to 28 ms.'),
    ] as const,
  ];

  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency at most 28 ms at Acme.', [
      'Latency <= 28 ms at Acme.',
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency at most 28 ms at Acme.', [
      'Latency ≤ 28 ms at Acme.',
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency under 28 ms at Acme.', [
      'Latency < 28 ms at Acme.',
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Latency under 28 ms at Acme.', [
      'Latency at most 28 ms at Acme.',
    ]),
  ).toBe(true);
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
