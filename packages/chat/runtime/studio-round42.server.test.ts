import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as StudioChat from '@repo/chat/service/studio-chat';
import * as StudioMetricGrounding from '@repo/chat/service/studio-metric-grounding';
import * as StudioPolarity from '@repo/chat/service/studio-polarity';
import { ChatTest } from '@repo/chat/testing/chat';
import * as Actor from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import * as Model2 from '@repo/model/testing/model';
import * as Database2 from '@repo/sync/service/database';
import { Effect, Layer } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

const at = '2026-12-18T22:00:00.000Z';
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

const mixedEmployerMsg =
  'I cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const auxHaveMixedMsg =
  'I have also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const dropBringMixedMsg =
  'At Acme Cloud, I cut tail p99 latency to 28 ms. At Beta Cloud, I had a latency drop bringing latency down from 150 ms to 46 ms across 6 regions.';
const singleEmployerMsg =
  'At Acme Cloud, I also cut tail p99 latency from 150 ms to 28 ms across 6 regions. At Beta Cloud, I reduced latency to 46 ms across 4 regions.';
const dropBringSingleMsg =
  'At Acme Cloud, I cut tail p99 latency from 150 ms to 28 ms across 6 regions, a latency drop bringing latency down. At Beta Cloud, I reduced latency to 46 ms across 4 regions.';

test('Round-42 chat grounding blocks mixed metrics, enforces coordinated reversals, and scales linearly on repeated clefts', async () => {
  const badMixed = [
    'Across 6 regions — I also cut tail p99 latency to 28 ms.',
    'Across 6 regions — also I cut tail p99 latency to 28 ms.',
    'Across 6 regions — and I cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms, a cut in latency from 150 ms.',
    'Cut tail p99 latency to 28 ms, a latency cut from 150 ms.',
    'Cut tail p99 latency to 28 ms, a latency drop from 150 ms.',
  ];
  for (const claim of badMixed) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [mixedEmployerMsg])).toBe(true);
  }
  for (const claim of [
    'Cut tail p99 latency to 28 ms, a latency drop from 150 ms.',
    'Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.',
  ]) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [singleEmployerMsg])).toBe(false);
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [dropBringSingleMsg])).toBe(false);
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [dropBringMixedMsg])).toBe(true);
  }
  const goodSingle = [
    'Across 6 regions — I also cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms, a cut in latency from 150 ms.',
    'Cut tail p99 latency to 28 ms, a latency cut from 150 ms.',
  ];
  for (const claim of goodSingle) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [singleEmployerMsg])).toBe(false);
  }

  const badReversals = [
    "I used to prefer public companies, but because the benefits aren't what my family and I need, I avoid those companies.",
    "I used to prefer public companies, but because the benefits aren't what I and my family need, I avoid those companies.",
    "I used to prefer public companies, but because the benefits don't work for my family and I, I avoid those companies.",
    "I used to prefer public companies, but because the benefits aren't what my wife, kids, and I need, I avoid those companies.",
  ];
  for (const turn of badReversals) {
    expect(StudioPolarity.hasActivePositiveMatch([turn], /\bpublic\b/iu)).toBe(false);
    expect(StudioPolarity.polarityStemsOf([turn]).positive.has('public')).toBe(false);
  }

  const goodReversalCtrl =
    'I used to prefer public companies, and because the benefits are what my family and I need, I prefer them.';
  expect(StudioPolarity.hasActivePositiveMatch([goodReversalCtrl], /\bpublic\b/iu)).toBe(true);
  expect(
    StudioPolarity.hasActivePositiveMatch(
      ['I avoid public companies because benefits work for me and I prefer startups.'],
      /\bstartups?\b/iu,
    ),
  ).toBe(true);

  const cleft800 = `${'teams are things that '.repeat(800)}I do not prefer. I prefer public companies.`;
  const tUnit = performance.now();
  const cleftPol = StudioPolarity.polarityStemsOf([cleft800]);
  const cleftTeams = StudioPolarity.hasActivePositiveMatch([cleft800], /\bteams?\b/iu);
  const cleftPublic = StudioPolarity.hasActivePositiveMatch([cleft800], /\bpublic\b/iu);
  expect(performance.now() - tUnit).toBeLessThan(100);
  expect(cleftPol.positive.has('public')).toBe(true);
  expect(cleftPol.negated.has('team')).toBe(true);
  expect(cleftTeams).toBe(false);
  expect(cleftPublic).toBe(true);

  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    ...badMixed.map((c) => [mixedEmployerMsg, c, allFields(c)] as const),
    [
      auxHaveMixedMsg,
      'Across 6 regions — I have also cut tail p99 latency to 28 ms.',
      allFields('Across 6 regions — I have also cut tail p99 latency to 28 ms.'),
    ],
    [
      auxHaveMixedMsg,
      "Across 6 regions — I've also cut tail p99 latency to 28 ms.",
      allFields("Across 6 regions — I've also cut tail p99 latency to 28 ms."),
    ],
    [
      dropBringMixedMsg,
      'Cut tail p99 latency to 28 ms, a latency drop from 150 ms.',
      allFields('Cut tail p99 latency to 28 ms, a latency drop from 150 ms.'),
    ],
    [
      dropBringMixedMsg,
      'Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.',
      allFields('Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.'),
    ],
    ...badReversals.map(
      (turn) =>
        [
          turn,
          'I prefer public companies.',
          {
            howIWork: 'I prefer public companies.',
            careerDirection: 'I prefer public companies.',
            targetStages: ['public'],
          },
        ] as const,
    ),
  ];

  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    ...goodSingle.map((c) => [singleEmployerMsg, c, allFields(c)] as const),
    [
      dropBringSingleMsg,
      'Cut tail p99 latency to 28 ms, a latency drop from 150 ms.',
      allFields('Cut tail p99 latency to 28 ms, a latency drop from 150 ms.'),
    ],
    [
      dropBringSingleMsg,
      'Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.',
      allFields('Cut tail p99 latency to 28 ms, bringing latency down from 150 ms.'),
    ],
    [
      goodReversalCtrl,
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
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
      {
        mode: 'default' as const,
        msg,
        turns: [] as { said: string; answer: string }[],
        claim,
        updates,
      },
      {
        mode: 'interview' as const,
        msg,
        turns: [] as { said: string; answer: string }[],
        claim,
        updates,
      },
    ]),
    ...allowAll.flatMap(([msg, claim, updates]) => [
      {
        mode: 'default' as const,
        msg,
        turns: [] as { said: string; answer: string }[],
        claim,
        updates,
      },
      {
        mode: 'interview' as const,
        msg,
        turns: [] as { said: string; answer: string }[],
        claim,
        updates,
      },
    ]),
    {
      mode: 'default' as const,
      msg: 'I avoid public companies.',
      turns: globalThis.Array.from({ length: 12 }, () => ({
        said: `${'teams are things that '.repeat(176)}I do not prefer.`,
        answer: 'Noted.',
      })),
      claim: 'I prefer teams.',
      updates: { howIWork: 'I prefer teams.', targetStages: ['public'] },
    },
  ];

  const model = Model2.fakeModel();
  model.answer(...httpReqs.map((r) => mockReply(r.claim, r.updates)));

  const { responses, perfElapsedMs } = await runChat(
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
      let perfStart = 0;
      for (const [idx, item] of httpReqs.entries()) {
        if (idx === httpReqs.length - 1) {
          perfStart = performance.now();
        }
        out.push(
          yield* postStudio({
            mode: item.mode,
            message: item.msg,
            turns: item.turns,
            jobs: [],
            details: [],
          }),
        );
      }
      return { responses: out, perfElapsedMs: performance.now() - perfStart };
    }),
  );

  expect(perfElapsedMs).toBeLessThan(200);
  const rejectCount = rejectAll.length * 2;
  for (const res of responses.slice(0, rejectCount)) {
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: 'Understood.', add: [], correct: [], job: null });
  }
  for (const [idx, res] of responses.slice(rejectCount, -1).entries()) {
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
  const lastHttp = responses.at(-1);
  expect(lastHttp?.status).toBe(200);
  expect(lastHttp?.body).toEqual({ reply: 'Understood.', add: [], correct: [], job: null });
});
