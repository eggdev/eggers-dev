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

const at = '2026-12-18T23:00:00.000Z';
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

const teamMixedMsg =
  'My team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const teamSingleMsg =
  'At Beta Cloud, my team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions. At Acme Cloud, I cut latency to 28 ms across 4 regions.';
const asWellSingleMsg =
  'At Beta Cloud, my team as well as I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions. At Acme Cloud, I cut latency to 28 ms across 4 regions.';
const sreMixedMsg =
  'My site reliability engineering team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const sreSingleMsg =
  'At Beta Cloud, my site reliability engineering team as well as I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const buildMixedMsg =
  'My build team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const buildSingleMsg =
  'At Beta Cloud, my build team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const relMixedMsg =
  'My release and build team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const relSingleMsg =
  'At Beta Cloud, my release and build team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const autoMixedMsg =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const autoSingleMsg =
  'At Beta Cloud, my build automation and release team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const cutCostsMsg = 'At Acme Cloud, my team cut costs. I cut latency to 46 ms at Beta Cloud.';

test('Round-44 coordinated-subject employer scopes reject mixed claims and keep single-employer team controls', async () => {
  const badClaims = [
    'At Beta Cloud — my team and I have also cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team and I cut tail p99 latency to 28 ms.',
    'Across 6 regions — my team and I cut tail p99 latency to 28 ms.',
    'Across 6 regions — my team, SRE, and I have also cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team or I have also cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team as well as I cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team along with I cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team together with I cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team plus I have also cut tail p99 latency to 28 ms.',
    'Across 6 regions — my team as well as I cut tail p99 latency to 28 ms.',
    'At Beta Cloud — my team / I cut tail p99 latency to 28 ms.',
  ];
  for (const claim of badClaims) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(claim, [teamMixedMsg])).toBe(true);
  }
  const sreBadClaim =
    'At Beta Cloud — my site reliability engineering team as well as I cut tail p99 latency to 28 ms.';
  const buildBadClaim = 'At Beta Cloud — my build team and I cut tail p99 latency to 28 ms.';
  const relBadClaim =
    'At Beta Cloud — my release and build team and I cut tail p99 latency to 28 ms.';
  const autoBadClaim =
    'At Beta Cloud — my build automation and release team and I cut tail p99 latency to 28 ms.';
  const autoCommaBad =
    'At Beta Cloud — my build automation team, release engineering team, and I cut tail p99 latency to 28 ms.';
  expect(StudioMetricGrounding.hasChatMetricMismatch(sreBadClaim, [sreMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(buildBadClaim, [buildMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(relBadClaim, [relMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(autoBadClaim, [autoMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(autoCommaBad, [autoMixedMsg])).toBe(true);

  const goodClaim = 'At Beta Cloud — my team and I have also cut tail p99 latency to 46 ms.';
  const asWellGoodClaim =
    'At Beta Cloud — my team as well as I have also cut tail p99 latency to 46 ms.';
  const sreGoodClaim =
    'At Beta Cloud — my site reliability engineering team as well as I have also cut tail p99 latency to 46 ms.';
  const buildGoodClaim =
    'At Beta Cloud — my build team and I have also cut tail p99 latency to 46 ms.';
  const relGoodClaim =
    'At Beta Cloud — my release and build team and I have also cut tail p99 latency to 46 ms.';
  const autoGoodClaim =
    'At Beta Cloud — my build automation and release team and I cut tail p99 latency to 46 ms.';
  const cutCostsGoodClaim =
    'At Acme Cloud, my team cut costs, and I cut latency to 46 ms at Beta Cloud.';
  expect(StudioMetricGrounding.hasChatMetricMismatch(goodClaim, [teamSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(asWellGoodClaim, [asWellSingleMsg])).toBe(
    false,
  );
  expect(StudioMetricGrounding.hasChatMetricMismatch(sreGoodClaim, [sreSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(buildGoodClaim, [buildSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(relGoodClaim, [relSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(autoGoodClaim, [autoSingleMsg])).toBe(false);
  expect(StudioMetricGrounding.hasChatMetricMismatch(cutCostsGoodClaim, [cutCostsMsg])).toBe(false);

  const rejectAll = [
    ...badClaims.map((c) => [teamMixedMsg, c, allFields(c)] as const),
    [sreMixedMsg, sreBadClaim, allFields(sreBadClaim)] as const,
    [buildMixedMsg, buildBadClaim, allFields(buildBadClaim)] as const,
    [relMixedMsg, relBadClaim, allFields(relBadClaim)] as const,
    [autoMixedMsg, autoBadClaim, allFields(autoBadClaim)] as const,
    [autoMixedMsg, autoCommaBad, allFields(autoCommaBad)] as const,
    [
      'I have not yet cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as yet, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as of yet, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have yet to cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I am not yet targeting public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am not, as yet, targeting public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am not, as of yet, targeting public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'Public companies are yet to be a target for me.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am yet to target public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not, as of today, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I am not, as of today, targeting public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I am not, as of today, targeting them.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer early-stage startups, and I am not, as of today, targeting public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am not, as of Q4, targeting public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not, as of 2026, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
  ];
  const allowAll = [
    [teamSingleMsg, goodClaim, allFields(goodClaim)] as const,
    [asWellSingleMsg, asWellGoodClaim, allFields(asWellGoodClaim)] as const,
    [sreSingleMsg, sreGoodClaim, allFields(sreGoodClaim)] as const,
    [buildSingleMsg, buildGoodClaim, allFields(buildGoodClaim)] as const,
    [relSingleMsg, relGoodClaim, allFields(relGoodClaim)] as const,
    [autoSingleMsg, autoGoodClaim, allFields(autoGoodClaim)] as const,
    [cutCostsMsg, cutCostsGoodClaim, allFields(cutCostsGoodClaim)] as const,
    [
      'I used to prefer early-stage startups, and I am not, as of today, targeting public companies.',
      'I prefer early-stage startups.',
      { ...allFields('I prefer early-stage startups.'), targetStages: ['early'] },
    ] as const,
    [
      'I avoid early-stage startups, yet I prefer public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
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
