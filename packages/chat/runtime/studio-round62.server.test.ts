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

const at = '2026-12-28T00:00:00.000Z';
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

test('Round-62 chat grounding closes signed rels, exact-vs-bound, exclusions, labels, ops, verbs, parens, and no-more-than', async () => {
  const rejectAll = [
    rj('Margin ≤-12% at Acme.', 'Margin ≥-12% at Acme.'),
    rj('Margin ≤+12% at Acme.', 'Margin ≥+12% at Acme.'),
    rj('Margin =-12% at Acme.', 'Margin !=-12% at Acme.'),
    rj('Margin <-12% at Acme.', 'Margin >-12% at Acme.'),
    rj('Latency < 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency ≤ 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency <> 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency = 28 ms at Acme.', 'Latency !== 28 ms at Acme.'),
    rj('Latency:<28 ms at Acme.', 'Latency:28 ms at Acme.'),
    rj(
      'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any time under any circumstances whatsoever.',
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(
      `I used to prefer public companies, but I avoid all companies with no exceptions${' '.repeat(130)}for anyone at any time under any circumstances.`,
      'I prefer public companies.',
      { targetStages: ['public'] },
    ),
    rj(`${base} Track API latency — ≤ 28 ms.`, 'Increase API throughput and track API latency.'),
    rj(`${base} Track API latency — <=28 ms.`, 'Increase API throughput and track API latency.'),
    rj(
      `${base} Track API latency: 28 ms.`,
      'Increase API throughput and track API latency: 28 ms.',
    ),
    rj(
      `${base} Track API latency = 28 ms.`,
      'Increase API throughput and track API latency = 28 ms.',
    ),
    rj(
      `${base} Track API latency (28 ms).`,
      'Increase API throughput and track API latency (28 ms).',
    ),
    rj(
      `${base} Track API latency [28 ms].`,
      'Increase API throughput and track API latency [28 ms].',
    ),
    rj(
      `${base} Track API latency - 28 ms.`,
      'Increase API throughput and track API latency - 28 ms.',
    ),
    rj(`${base} Spotify API latency.`, 'Increase API throughput and spotify API latency.'),
    rj(`${base} Midsize API latency.`, 'Increase API throughput and midsize API latency.'),
    rj(`${base} Noise API latency.`, 'Increase API throughput and noise API latency.'),
    rj(`${base} Cache API latency.`, 'Increase API throughput and cache API latency.'),
    rj(acmeBeta, 'At Beta=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta@=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta**my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta???=my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta===my team and I cut latency to 28 ms.'),
    rj(acmeBeta, 'At Beta!==my team and I cut latency to 28 ms.'),
    rj(
      'I have not, as of Jan. 1, 2026, at 5:00 p.m. (EST), exactly, today, so far, cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (UTC+05:30), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (EST, exactly), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
  ];
  const allowAll = [
    rj('Latency = 28 ms at Acme.', 'Latency 28 ms at Acme.'),
    rj('Latency no more than 28 ms at Acme.', 'Latency <= 28 ms at Acme.'),
    rj('Latency no less than 28 ms at Acme.', 'Latency >= 28 ms at Acme.'),
    rj(
      'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any medical emergency situation.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      'I prefer early-stage companies, and I avoid all companies under any medical conditions.',
      'I prefer early-stage companies.',
      { targetStages: ['early'] },
    ),
    rj(
      `${base} Track API throughput and analyze API latency.`,
      'Increase API throughput and analyze API latency.',
    ),
    rj(
      `${base} Track API throughput and analyse API latency.`,
      'Increase API throughput and analyse API latency.',
    ),
    rj(
      `${base} Track API throughput and compute API latency.`,
      'Increase API throughput and compute API latency.',
    ),
    rj(
      `${base} Track API throughput and troubleshoot API latency.`,
      'Increase API throughput and troubleshoot API latency.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (5 s), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (5 MB), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj(
      'I have not, as of Jan. 1 at 5:00 p.m. (EST, 5 s), cut latency to 28 ms.',
      'I cut latency to 28 ms.',
    ),
    rj('Why?? Cut latency to 28 ms at Acme.', 'Why?? Cut latency to 28 ms at Acme.'),
    rj('**28 ms** at Acme.', '**28 ms** at Acme.'),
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
