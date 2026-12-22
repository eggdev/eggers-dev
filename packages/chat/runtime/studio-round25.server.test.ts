import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as StudioChat from '@repo/chat/service/studio-chat';
import { ChatTest } from '@repo/chat/testing/chat';
import * as Actor from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import * as Model2 from '@repo/model/testing/model';
import * as Database2 from '@repo/sync/service/database';
import { Effect, Layer } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

const at = '2026-12-18T11:30:00.000Z';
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

const allFields = (claim: string) => ({
  howIWork: claim,
  targetProblems: claim,
  careerDirection: claim,
  workPace: claim,
});

test('HTTP /studio/chat blocks head-noun anaphor swaps and even-when/as reversals while keeping new-job and Well controls across modes', async () => {
  const rejectAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin? The margin was 12%. Net margin? The margin was -12%.',
      allFields('Gross margin? The margin was 12%. Net margin? The margin was -12%.'),
    ],
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin? The margin was 12bps. Net margin? The margin was -12bps.',
      allFields('Gross margin? The margin was 12bps. Net margin? The margin was -12bps.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'US margin? The margin was 12%. UK margin? The margin was -12%.',
      allFields('US margin? The margin was 12%. UK margin? The margin was -12%.'),
    ],
    [
      'US margin was -12bps and UK margin was 12bps.',
      'US margin? The margin was 12bps. UK margin? The margin was -12bps.',
      allFields('US margin? The margin was 12bps. UK margin? The margin was -12bps.'),
    ],
    [
      '2024 margin was -12% and 2025 margin was 12%.',
      '2024 margin? The margin was 12%. 2025 margin? The margin was -12%.',
      allFields('2024 margin? The margin was 12%. 2025 margin? The margin was -12%.'),
    ],
    [
      '2024 margin was -12bps and 2025 margin was 12bps.',
      '2024 margin? The margin was 12bps. 2025 margin? The margin was -12bps.',
      allFields('2024 margin? The margin was 12bps. 2025 margin? The margin was -12bps.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was 12% in the US. The margin was -12% in the UK.',
      allFields('The margin was 12% in the US. The margin was -12% in the UK.'),
    ],
    [
      'US margin was -12bps and UK margin was 12bps.',
      'The margin was 12bps in the US. The margin was -12bps in the UK.',
      allFields('The margin was 12bps in the US. The margin was -12bps in the UK.'),
    ],
    [
      'Q1 margin was -12% and Q2 margin was 12%.',
      'The margin was 12% in Q1. The margin was -12% in Q2.',
      allFields('The margin was 12% in Q1. The margin was -12% in Q2.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was 12% (in the US). The margin was -12% (in the UK).',
      allFields('The margin was 12% (in the US). The margin was -12% (in the UK).'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was 12% — US. The margin was -12% — UK.',
      allFields('The margin was 12% — US. The margin was -12% — UK.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was 12%, US. The margin was -12%, UK.',
      allFields('The margin was 12%, US. The margin was -12%, UK.'),
    ],
    [
      'Last quarter, US margin was -12% and UK margin was 12%.',
      'The margin was 12%, in the US, last quarter.',
      allFields('The margin was 12%, in the US, last quarter.'),
    ],
    ...(
      [
        'even when my friends like them',
        'even as my friends like them',
        'even while my friends like them',
        'even after my friends like them',
        'even when my friends work there',
        'even when my friends work there on weekends',
        'even when my friends commute there',
        'even when my friends travel there',
        'even if they offer remote work',
        'even as my friends work there',
        'even when my team works there',
        'even when my friends hold roles there',
        'even if their jobs pay well',
        'because their teams move slowly',
        'despite their remote policy',
        'because of their remote policy',
        'even with their remote policy',
        'given their remote policy',
        'even if the pay is excellent',
        'because the culture is slow',
        'because they do not offer benefits',
        'because their teams do not move fast enough',
      ] as const
    ).map(
      (clause) =>
        [
          `I used to prefer public companies, but ${clause}, I avoid them.`,
          'I prefer public companies.',
          { ...allFields('I prefer public companies.'), targetStages: ['public'] },
        ] as const,
    ),
  ];

  const allowAll: ReadonlyArray<readonly [string, string, globalThis.Record<string, unknown>]> = [
    [
      'I prefer public companies. Since my new job requires commuting, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Since my project takes forever, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. While my new job pays well, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Since daily commuting takes forever, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'I prefer public companies. Even when tech startups recruit them, I avoid it.',
      'I prefer public companies.',
      { howIWork: 'I prefer public companies.', targetStages: ['public'] },
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was -12% in the US. The margin was 12% in the UK.',
      allFields('The margin was -12% in the US. The margin was 12% in the UK.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was -12% (in the US). The margin was 12% (in the UK).',
      allFields('The margin was -12% (in the US). The margin was 12% (in the UK).'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was -12% — US. The margin was 12% — UK.',
      allFields('The margin was -12% — US. The margin was 12% — UK.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'The margin was -12%, US. The margin was 12%, UK.',
      allFields('The margin was -12%, US. The margin was 12%, UK.'),
    ],
    [
      'Last quarter, US margin was -12% and UK margin was 12%.',
      'The margin was -12%, in the US, last quarter.',
      allFields('The margin was -12%, in the US, last quarter.'),
    ],
    [
      'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions.',
      'Cut tail p99 latency to 28 ms across 4 regions at Acme Cloud.',
      allFields('Cut tail p99 latency to 28 ms across 4 regions at Acme Cloud.'),
    ],
    [
      'At Acme Cloud, I cut tail p99 latency from 120 ms to 28 ms across 4 regions.',
      'Cut tail p99 latency to 28 ms across 4 regions (at Acme Cloud).',
      allFields('Cut tail p99 latency to 28 ms across 4 regions (at Acme Cloud).'),
    ],
    [
      'US margin was -12bps and UK margin was 12bps.',
      'The margin was -12bps in the US. The margin was 12bps in the UK.',
      allFields('The margin was -12bps in the US. The margin was 12bps in the UK.'),
    ],
    [
      'Q1 margin was -12% and Q2 margin was 12%.',
      'The margin was -12% in Q1. The margin was 12% in Q2.',
      allFields('The margin was -12% in Q1. The margin was 12% in Q2.'),
    ],
    [
      'Gross margin was -12% and net margin was 12%.',
      'Gross margin? Well, it was -12%. Net margin? Well, it was 12%.',
      allFields('Gross margin? Well, it was -12%. Net margin? Well, it was 12%.'),
    ],
    [
      'Gross margin was -12bps and net margin was 12bps.',
      'Gross margin? Well, it was -12bps. Net margin? Well, it was 12bps.',
      allFields('Gross margin? Well, it was -12bps. Net margin? Well, it was 12bps.'),
    ],
    [
      'US margin was -12% and UK margin was 12%.',
      'US margin? The margin was -12%. UK margin? The margin was 12%.',
      allFields('US margin? The margin was -12%. UK margin? The margin was 12%.'),
    ],
    [
      'US margin was -12bps and UK margin was 12bps.',
      'US margin? The margin was -12bps. UK margin? The margin was 12bps.',
      allFields('US margin? The margin was -12bps. UK margin? The margin was 12bps.'),
    ],
    [
      '2024 margin was -12% and 2025 margin was 12%.',
      '2024 margin? The margin was -12%. 2025 margin? The margin was 12%.',
      allFields('2024 margin? The margin was -12%. 2025 margin? The margin was 12%.'),
    ],
    [
      '2024 margin was -12bps and 2025 margin was 12bps.',
      '2024 margin? The margin was -12bps. 2025 margin? The margin was 12bps.',
      allFields('2024 margin? The margin was -12bps. 2025 margin? The margin was 12bps.'),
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
