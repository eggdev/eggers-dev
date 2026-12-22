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

const at = '2026-12-18T22:30:00.000Z';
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

const distinctThreeLetterWords = (count: number): string =>
  globalThis.Array.from({ length: count }, (_, i) =>
    String.fromCodePoint(
      97 + (Math.floor(i / 676) % 26),
      97 + (Math.floor(i / 26) % 26),
      97 + (i % 26),
    ),
  ).join(', ');

const employerMsg =
  'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions. At Beta Cloud, I cut tail p99 latency from 150 ms to 46 ms across 6 regions. I also built APIs. I improved throughput.';

test('Round-41 chat grounding blocks mixed metrics and possessive free-relative reversals while scaling linearly', async () => {
  const badMetrics = [
    'Across 6 regions — I cut tail p99 latency to 28 ms.',
    'Across 6 regions (at Beta Cloud), I cut tail p99 latency to 28 ms.',
    'Across 6 regions, at Acme Cloud, I cut tail p99 latency to 28 ms.',
    'Across 6 regions, Beta Cloud, I cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms at Acme Cloud (also at Beta Cloud).',
    'Cut tail p99 latency to 28 ms, improved from 150 ms.',
  ];
  const goodMetrics = [
    'Across 4 regions — I cut tail p99 latency to 28 ms.',
    'Across 4 regions (at Acme Cloud), I cut tail p99 latency to 28 ms.',
    'Across 4 regions, at Acme Cloud, I cut tail p99 latency to 28 ms.',
    'Cut tail p99 latency to 28 ms, improved from 120 ms.',
  ];
  for (const bad of badMetrics) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(bad, [employerMsg])).toBe(true);
  }
  for (const good of goodMetrics) {
    expect(StudioMetricGrounding.hasChatMetricMismatch(good, [employerMsg])).toBe(false);
  }

  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    ...badMetrics.map((bad) => [employerMsg, bad, allFields(bad)] as const),
    [
      "I used to prefer public companies, but because the benefits aren't what my family needs, I avoid those companies.",
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
    [
      "I used to prefer public companies, but because the benefits aren't what my family needs, I avoid them.",
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
  ];
  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    ...goodMetrics.map((good) => [employerMsg, good, allFields(good)] as const),
    [
      'I used to prefer public companies, and because the benefits are what my family needs, I still prefer those companies.',
      'I prefer public companies.',
      {
        howIWork: 'I prefer public companies.',
        careerDirection: 'I prefer public companies.',
        targetStages: ['public'],
      },
    ],
  ];

  for (const mode of ['default', 'interview'] as const) {
    for (const [message, claim, updates] of rejectAll) {
      const checked = StudioChat.checkedAnswer(unitPrompt, mockReply(claim, updates).json, {
        mode,
        jobs: [],
        details: [],
        turns: [],
        message,
      });
      expect(checked.add).toEqual([]);
      expect(checked.correct).toEqual([]);
      expect(checked.updates).toBeUndefined();
    }
    for (const [message, claim, updates] of allowAll) {
      const checked = StudioChat.checkedAnswer(unitPrompt, mockReply(claim, updates).json, {
        mode,
        jobs: [],
        details: [],
        turns: [],
        message,
      });
      expect(checked.add).toHaveLength(1);
      expect(checked.correct).toHaveLength(1);
      expect(checked.updates).toEqual(updates);
    }
  }

  for (const longMsg of [
    `I prefer early-stage, ${'teams and '.repeat(1600)}public companies.`,
    `I prefer early-stage, ${'teams and '.repeat(1600)}public companies are something that I do not prefer.`,
  ]) {
    const t0 = performance.now();
    const res = StudioChat.checkedAnswer(
      unitPrompt,
      mockReply('I prefer public companies.', { targetStages: ['public'] }).json,
      { mode: 'default', jobs: [], details: [], turns: [], message: longMsg },
    );
    expect(performance.now() - t0).toBeLessThan(100);
    expect(res.updates).toEqual(longMsg.includes('not') ? undefined : { targetStages: ['public'] });
  }

  const metricOnlyEmployerMsg =
    'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions. At Beta Cloud, I cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
  const tDistinct = performance.now();
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      `${distinctThreeLetterWords(4000)}, Cut tail p99 latency to 28 ms at Acme Cloud.`,
      [metricOnlyEmployerMsg],
    ),
  ).toBe(false);
  expect(performance.now() - tDistinct).toBeLessThan(100);

  const distinctHttpMsg = `${distinctThreeLetterWords(720)}, Cut tail p99 latency to 28 ms at Acme Cloud.`;
  const teamsPosHttpMsg = `I prefer early-stage, ${'teams and '.repeat(390)}public companies.`;
  const apiClaim = 'Cut tail p99 latency to 28 ms at Acme Cloud.';
  const reqs = [
    ...rejectAll.flatMap(([message, claim, updates]) =>
      (['default', 'interview'] as const).map((mode) => ({ mode, message, claim, updates })),
    ),
    ...allowAll.flatMap(([message, claim, updates]) =>
      (['default', 'interview'] as const).map((mode) => ({ mode, message, claim, updates })),
    ),
    ...(['default', 'interview'] as const).map((mode) => ({
      mode,
      message: `${metricOnlyEmployerMsg} ${distinctHttpMsg}`,
      claim: apiClaim,
      updates: allFields(apiClaim),
    })),
    ...(['default', 'interview'] as const).map((mode) => ({
      mode,
      message: teamsPosHttpMsg,
      claim: 'I prefer public companies.',
      updates: { targetStages: ['public'] },
    })),
  ];

  const model = Model2.fakeModel();
  model.answer(...reqs.map((r) => mockReply(r.claim, r.updates)));

  const { responses, perfMs } = await runChat(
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
      const perfIdx = rejectAll.length * 2 + allowAll.length * 2;
      for (const [idx, item] of reqs.entries()) {
        if (idx === perfIdx) {
          perfStart = performance.now();
        }
        out.push(
          yield* postStudio({
            mode: item.mode,
            message: item.message,
            turns: [],
            jobs: [],
            details: [],
          }),
        );
      }
      return { responses: out, perfMs: performance.now() - perfStart };
    }),
  );

  expect(perfMs).toBeLessThan(150);
  const rejectCount = rejectAll.length * 2;
  for (const res of responses.slice(0, rejectCount)) {
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: 'Understood.', add: [], correct: [], job: null });
  }
  for (const [idx, res] of responses.slice(rejectCount).entries()) {
    const req = reqs[rejectCount + idx];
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
