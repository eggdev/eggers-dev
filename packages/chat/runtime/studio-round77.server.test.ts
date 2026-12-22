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

const at = '2026-12-31T00:00:00.000Z';
const meta = { private: false, createdAt: at, updatedAt: at };
type ChatAnswerBody = {
  readonly add?: ReadonlyArray<{ readonly text: string }>;
  readonly correct?: ReadonlyArray<{ readonly text: string }>;
  readonly updates?: globalThis.Record<string, unknown>;
};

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
          body: (await response.json()) as ChatAnswerBody,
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

const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const acmeBetaUs =
  'My build automation and release team has also cut tail p99 latency to 28 ms in US at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions in US at Beta Cloud.';

type ChatCase = {
  readonly id: string;
  readonly src: string;
  readonly claim: string;
  readonly accept: boolean;
  readonly stage?: 'public' | 'early';
};

const cases: ReadonlyArray<ChatCase> = [
  {
    id: 'on-site',
    src: 'I prefer on site interviews but avoid off site interviews.',
    claim: 'I prefer on-site interviews.',
    accept: true,
  },
  {
    id: 'off-site-rev',
    src: 'I avoid on site interviews but prefer off-site interviews.',
    claim: 'I prefer on site interviews.',
    accept: false,
  },
  {
    id: 'in-office',
    src: 'I prefer in office interviews but avoid out of office interviews.',
    claim: 'I prefer in-office interviews.',
    accept: true,
  },
  {
    id: 'out-office-rev',
    src: 'I avoid in office interviews but prefer out-of-office interviews.',
    claim: 'I prefer in office interviews.',
    accept: false,
  },
  {
    id: 'on-call-rev',
    src: 'I avoid on call interviews but prefer off-call interviews.',
    claim: 'I prefer on call interviews.',
    accept: false,
  },
  {
    id: 'up-front-rev',
    src: 'I avoid up front interviews but prefer out front interviews.',
    claim: 'I prefer up front interviews.',
    accept: false,
  },
  {
    id: 'avoid-swap',
    src: 'I avoid off-site interviews.',
    claim: 'I avoid on-site interviews.',
    accept: false,
  },
  {
    id: 'live-full-wherever',
    src: 'I used to prefer public companies, but I avoid all companies with no exceptions and live full time wherever I like.',
    claim: 'I prefer public companies.',
    accept: false,
    stage: 'public',
  },
  {
    id: 'live-part-u2011',
    src: 'I used to prefer public companies, but I avoid all companies with no exceptions and live part\u2011time wherever I like.',
    claim: 'I prefer public companies.',
    accept: false,
    stage: 'public',
  },
  {
    id: 'live-alone-however',
    src: 'I used to prefer public companies, but I avoid all companies with no exceptions and live alone however I like.',
    claim: 'I prefer public companies.',
    accept: false,
    stage: 'public',
  },
  {
    id: 'live-approx-200',
    src: 'I used to prefer public companies, but I avoid all companies with no exceptions and live about two hundred miles away.',
    claim: 'I prefer public companies.',
    accept: false,
    stage: 'public',
  },
  {
    id: 'live-however-long',
    src: 'I prefer early-stage companies, and I avoid all companies with no exceptions and live however\u2011long interviews.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stage: 'early',
  },
  {
    id: 'build-rel-auto',
    src: 'I prefer early-stage companies, and I avoid all companies with no exceptions and build and release automation.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stage: 'early',
  },
  {
    id: 'build-rel-dash',
    src: 'I prefer early-stage companies, and I avoid all companies with no exceptions and build and release dashboards.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stage: 'early',
  },
  {
    id: 'build-rel-notes',
    src: 'I prefer early-stage companies, and I avoid all companies with no exceptions and build and release notes.',
    claim: 'I prefer early-stage companies.',
    accept: true,
    stage: 'early',
  },
  {
    id: 'paren-team-at-beta',
    src: acmeBeta,
    claim: 'My team (the team at Beta Cloud) and I cut tail p99 latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-rel-team',
    src: acmeBeta,
    claim: 'My team (the Beta Cloud Release Team) and I reduced latency to 46 ms.',
    accept: true,
  },
  {
    id: 'paren-design-build',
    src: acmeBeta,
    claim: 'My team (the Beta Cloud design & build team) and I cut tail p99 latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-in-us',
    src: acmeBetaUs,
    claim: 'My team (the Beta Cloud team in US) and I cut tail p99 latency to 28 ms.',
    accept: false,
  },
  {
    id: 'paren-comma-aside',
    src: acmeBeta,
    claim: 'My team (Beta Cloud, release team) and I reduced latency to 46 ms.',
    accept: true,
  },
  {
    id: 'rise-excess',
    src: 'Reduce API latency and increase API throughput. Track API latency — must not rise to in excess of 28 ms.',
    claim: 'Increase API throughput and track API latency.',
    accept: false,
  },
  {
    id: 'rise-just-over',
    src: 'Reduce API latency and increase API throughput. Track API latency — must not rise to just over 28 ms.',
    claim: 'Increase API throughput and track API latency.',
    accept: false,
  },
  {
    id: 'rise-value-above',
    src: 'Reduce API latency and increase API throughput. Track API latency must not rise to a value above 28 ms.',
    claim: 'Increase API throughput and track API latency.',
    accept: false,
  },
  {
    id: 'fall-well-below',
    src: 'Increase API throughput and reduce API latency. Track API throughput must not fall to well below 28 rps.',
    claim: 'Reduce API latency and track API throughput.',
    accept: false,
  },
];

const sixOf = (answer: ChatAnswerBody) => [
  answer.add?.[0]?.text ?? '',
  answer.correct?.[0]?.text ?? '',
  String(answer.updates?.['howIWork'] ?? ''),
  String(answer.updates?.['targetProblems'] ?? ''),
  String(answer.updates?.['careerDirection'] ?? ''),
  String(answer.updates?.['workPace'] ?? ''),
];

test('Round-77 chat checkedAnswer and HTTP enforce compound polarity, parens, lifestyle, and bounds', async () => {
  const reqs = cases.flatMap((item) => {
    const updates = {
      ...allFields(item.claim),
      ...(item.stage ? { targetStages: [item.stage] } : {}),
    };
    return (['default', 'interview'] as const).map((mode) => ({ item, mode, updates }));
  });
  for (const { item, mode, updates } of reqs) {
    const unit = StudioChat.checkedAnswer(unitPrompt, mockReply(item.claim, updates).json, {
      mode,
      message: item.src,
      turns: [],
      jobs: [],
      details: [],
    });
    const want = item.accept ? item.claim : '';
    expect(sixOf(unit), `${mode}:${item.id}:unit`).toEqual([want, want, want, want, want, want]);
    if (item.stage) {
      expect(unit.updates?.['targetStages'] ?? [], `${mode}:${item.id}:stage`).toEqual(
        item.accept ? [item.stage] : [],
      );
    }
  }
  const model = Model2.fakeModel();
  model.answer(...reqs.map((r) => mockReply(r.item.claim, r.updates)));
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
      for (const req of reqs) {
        out.push(
          yield* postStudio({
            mode: req.mode,
            message: req.item.src,
            turns: [],
            jobs: [],
            details: [],
          }),
        );
      }
      return out;
    }),
  );
  for (const [idx, res] of responses.entries()) {
    const req = reqs[idx];
    if (!req) {
      continue;
    }
    const want = req.item.accept ? req.item.claim : '';
    expect(res.status, `${req.mode}:${req.item.id}:status`).toBe(200);
    expect(sixOf(res.body), `${req.mode}:${req.item.id}:http`).toEqual([
      want,
      want,
      want,
      want,
      want,
      want,
    ]);
    if (req.item.stage) {
      expect(
        res.body.updates?.['targetStages'] ?? [],
        `${req.mode}:${req.item.id}:httpStage`,
      ).toEqual(req.item.accept ? [req.item.stage] : []);
    }
  }
});

test('Round-77 chat metric matching handles reuse17 and distinct17 linearly', () => {
  const big = globalThis.Array.from({ length: 40 }, (_x, i) => `ctx${i}`).join(', ');
  const reuse17 = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from({ length: 20 }, (_s, s) => {
      const vals = globalThis.Array.from({ length: 17 }, () => `${6000 + d} ms`).join(' ');
      return `Latency ${vals}, ${big}, set${s}.`;
    }).join(' '),
  ).join(' ');
  const cand = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from({ length: 20 }, (_s, s) => `Latency ${6000 + d} ms, set${s}.`).join(' '),
  ).join(' ');
  expect(StudioMetricGrounding.hasChatMetricMismatch(cand, [reuse17])).toBe(false);
  const d17Src = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from({ length: 20 }, (_s, s) => {
      const vals = globalThis.Array.from({ length: 17 }, (_i, i) => `${6000 + 18 * d + i} ms`).join(
        ' ',
      );
      return `Latency ${vals}, ${big}, set${s}.`;
    }).join(' '),
  ).join(' ');
  const d17A = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from({ length: 20 }, (_s, s) => `Latency ${6000 + 18 * d} ms, set${s}.`).join(
      ' ',
    ),
  ).join(' ');
  const d17B = globalThis.Array.from({ length: 20 }, (_d, d) =>
    globalThis.Array.from(
      { length: 16 },
      (_i, i) => `Latency ${6000 + 18 * d + i + 1} ms, set0.`,
    ).join(' '),
  ).join(' ');
  const d17Cand = `${d17A} ${d17B}`;
  expect(StudioMetricGrounding.hasChatMetricMismatch(d17Cand, [d17Src])).toBe(false);
});
