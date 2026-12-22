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

const at = '2026-12-18T20:00:00.000Z';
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
  facts: [{ id: 'f1', projectId: 'p1', text: 'Tracked margin shifts.', ...meta }],
});

const employerMsg =
  'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions. At Beta Cloud, I cut tail p99 latency from 150 ms to 46 ms across 6 regions.';
const fiscalMsg =
  'Last fiscal year, US margin was -12% and UK margin was 12%. Last calendar year, US margin was 12% and UK margin was -12%.';
const quarterMsg =
  'Last quarter, US margin was -12% and UK margin was 12%. This quarter, US margin was 12% and UK margin was -12%.';

test('Round-32 chat grounding blocks fiscal/calendar, employer, spaced-paren quarter, and for-me reversals while allowing period paraphrases', async () => {
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Last fiscal year, US margin was 12%.', [
      fiscalMsg,
    ]),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Last calendar year, US margin was -12%.', [
      fiscalMsg,
    ]),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('Previous fiscal year, US margin was -12%.', [
      fiscalMsg,
    ]),
  ).toBe(false);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Cut tail p99 latency to 28 ms (6 regions) at Beta Cloud.',
      [employerMsg],
    ),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Cut tail p99 latency to 28 ms: 6 regions at Beta Cloud.',
      [employerMsg],
    ),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch(
      'Cut tail p99 latency to 28 ms / 6 regions at Beta Cloud.',
      [employerMsg],
    ),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was 12% (US) — last quarter.', [
      quarterMsg,
    ]),
  ).toBe(true);
  expect(
    StudioMetricGrounding.hasChatMetricMismatch('The margin was -12% (US) — previous quarter.', [
      quarterMsg,
    ]),
  ).toBe(false);

  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      fiscalMsg,
      'Last fiscal year, US margin was 12%.',
      allFields('Last fiscal year, US margin was 12%.'),
    ],
    [
      fiscalMsg,
      'Last calendar year, US margin was -12%.',
      allFields('Last calendar year, US margin was -12%.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms (6 regions) at Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms (6 regions) at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms: 6 regions at Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms: 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms / 6 regions at Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms / 6 regions at Beta Cloud.'),
    ],
    [
      quarterMsg,
      'The margin was 12% (US) — last quarter.',
      allFields('The margin was 12% (US) — last quarter.'),
    ],
    [
      'I used to prefer public companies, but because the benefits are not great for me, I avoid them.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but because the teams do not suit me, I avoid them.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms — 6 regions at Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms — 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, 6 regions at Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms, 6 regions at Beta Cloud.'),
    ],
    [
      quarterMsg,
      'The margin was 12% (US) | last quarter.',
      allFields('The margin was 12% (US) | last quarter.'),
    ],
    [
      'I used to prefer public companies, but because the benefits do not suit my family, I avoid them.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      'I used to prefer public companies, but because the benefits do not meet my expectations, I avoid them.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, with 6 regions at Beta Cloud.',
      allFields('Cut tail p99 latency to 28 ms, with 6 regions at Beta Cloud.'),
    ],
    [
      'I used to prefer public companies, but because the benefits are not great for our team, I avoid them.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, at Beta Cloud across 6 regions.',
      allFields('Cut tail p99 latency to 28 ms, at Beta Cloud across 6 regions.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms, at Beta Cloud, 6 regions.',
      allFields('Cut tail p99 latency to 28 ms, at Beta Cloud, 6 regions.'),
    ],
    [
      'I used to prefer public companies, but because the benefits are not compatible with my needs, I avoid them.',
      'I prefer public companies.',
      { ...allFields('I prefer public companies.'), targetStages: ['public'] },
    ],
  ];

  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      fiscalMsg,
      'Previous fiscal year, US margin was -12%.',
      allFields('Previous fiscal year, US margin was -12%.'),
    ],
    [
      quarterMsg,
      'The margin was 12% (US) — current quarter.',
      allFields('The margin was 12% (US) — current quarter.'),
    ],
    [
      quarterMsg,
      'The margin was -12%, in the US, previous quarter.',
      allFields('The margin was -12%, in the US, previous quarter.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms (6 regions) at Beta Cloud.',
      allFields('Cut tail p99 latency to 46 ms (6 regions) at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms: 6 regions at Beta Cloud.',
      allFields('Cut tail p99 latency to 46 ms: 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms / 6 regions at Beta Cloud.',
      allFields('Cut tail p99 latency to 46 ms / 6 regions at Beta Cloud.'),
    ],
    [
      'I prefer public companies. Because external recruiters keep spamming me, I avoid them.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      quarterMsg,
      'The margin was -12% (US) during the last quarter.',
      allFields('The margin was -12% (US) during the last quarter.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms — 6 regions at Beta Cloud.',
      allFields('Cut tail p99 latency to 46 ms — 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms, with 6 regions at Beta Cloud.',
      allFields('Cut tail p99 latency to 46 ms, with 6 regions at Beta Cloud.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 28 ms at Acme Cloud, with Beta Cloud at 46 ms.',
      allFields('Cut tail p99 latency to 28 ms at Acme Cloud, with Beta Cloud at 46 ms.'),
    ],
    [
      employerMsg,
      'Cut tail p99 latency to 46 ms, at Beta Cloud across 6 regions.',
      allFields('Cut tail p99 latency to 46 ms, at Beta Cloud across 6 regions.'),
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

  const reqs = [...rejectAll, ...allowAll].flatMap(([message, claim, updates]) =>
    (['default', 'interview'] as const).map((mode) => ({ mode, message, claim, updates })),
  );
  const model = Model2.fakeModel();
  model.answer(...reqs.map((r) => mockReply(r.claim, r.updates)));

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
        { id: 'f1', projectId: 'p1', text: 'Tracked margin shifts.', at },
        ctx,
      );
      const out = [];
      for (const item of reqs) {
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
      return out;
    }),
  );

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
        { factId: 'f1', projectName: 'Margin', before: 'Tracked margin shifts.', text: req?.claim },
      ],
      job: null,
      updates: req?.updates,
    });
  }
});
