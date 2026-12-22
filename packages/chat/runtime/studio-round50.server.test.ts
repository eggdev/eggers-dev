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

const at = '2026-12-19T00:00:00.000Z';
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

const autoMixedMsg =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const autoSingleMsg =
  'At Beta Cloud, my build automation and release team and I have also cut tail p99 latency from 150 ms to 46 ms across 6 regions.';

test('Round-50 chat grounding blocks parenthesized subjects, calendar-date parentheticals, and quadratic build scans', async () => {
  const badParen =
    'At Beta Cloud — my build automation and release team (and I) cut tail p99 latency to 28 ms.';
  const goodParen =
    'At Beta Cloud — my build automation and release team (and I) cut tail p99 latency to 46 ms.';
  expect(StudioMetricGrounding.hasChatMetricMismatch(badParen, [autoMixedMsg])).toBe(true);
  expect(StudioMetricGrounding.hasChatMetricMismatch(goodParen, [autoSingleMsg])).toBe(false);

  const repeatedBuild = `At Beta Cloud — my ${'build '.repeat(5000)}team and I cut tail p99 latency to 28 ms.`;
  const buildStart = performance.now();
  expect(StudioMetricGrounding.hasChatMetricMismatch(repeatedBuild, [autoMixedMsg])).toBe(true);
  expect(performance.now() - buildStart).toBeLessThan(80);

  const rejectAll = [
    [autoMixedMsg, badParen, allFields(badParen)] as const,
    [
      'I have not, as of May 1, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not, as of May 1, 2026, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I am not, as of May 1, targeting public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I am not, as of May 1, targeting them.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I am not, as of early May, targeting public companies.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I have ruled them out.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      "I used to prefer public companies, but I'm not targeting them for my next role.",
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I stopped targeting them.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I have not — as of May 1, 2026 — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      autoMixedMsg,
      'At Beta Cloud / my build automation and release team and I cut tail p99 latency to 28 ms.',
      allFields(
        'At Beta Cloud / my build automation and release team and I cut tail p99 latency to 28 ms.',
      ),
    ] as const,
    [
      'I used to prefer public companies, but I have ruled public companies out.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I prefer early-stage startups, and I have ruled public companies out.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      "I haven't yet — as of May 1, 2026 — cut latency to 28 ms.",
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 5:00 p.m. EST — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta/ my team and I cut latency to 28 ms.',
      allFields('At Beta/ my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta /my team and I cut latency to 28 ms.',
      allFields('At Beta /my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of 2026-05-01T14:30:00.000Z — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at noon — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta|my team and I cut latency to 28 ms.',
      allFields('At Beta|my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta/(my team and I) cut latency to 28 ms.',
      allFields('At Beta/(my team and I) cut latency to 28 ms.'),
    ] as const,
    [
      'I used to prefer public companies, but I have ruled public companies and large startups out.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I prefer early-stage companies, and I have ruled public companies out.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta • my team and I cut latency to 28 ms.',
      allFields('At Beta • my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.',
      'At Beta || my team and I cut latency to 28 ms.',
      allFields('At Beta || my team and I cut latency to 28 ms.'),
    ] as const,
    [
      'I have not — as of Jan. 1, 2026 at 12 noon — cut latency to 28 ms.',
      'I cut latency to 28 ms.',
      allFields('I cut latency to 28 ms.'),
    ] as const,
    [
      'I used to prefer public companies, but I have ruled all companies out for personal reasons.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I used to prefer public companies, but I have ruled public companies and B2B startups out.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
  ];
  const allowAll = [
    [autoSingleMsg, goodParen, allFields(goodParen)] as const,
    [
      "I used to prefer public companies, and I haven't ruled them out.",
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      "I used to prefer public companies, but I haven't ruled all companies out.",
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ] as const,
    [
      'I prefer early-stage startups, and I have ruled public companies out.',
      'I prefer early-stage startups.',
      { ...allFields('I prefer early-stage startups.'), targetStages: ['early'] },
    ] as const,
    [
      'I prefer early-stage companies, and I have ruled public companies out.',
      'I prefer early-stage companies.',
      { ...allFields('I prefer early-stage companies.'), targetStages: ['early'] },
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
