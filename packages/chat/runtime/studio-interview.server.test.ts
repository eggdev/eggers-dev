import { expect, test } from 'bun:test';

import { studioChatLimits } from '@repo/chat/contract/chat';
import { askStudioRoute } from '@repo/chat/runtime/routes.server';
import { ChatTest } from '@repo/chat/testing/chat';
import type { Model } from '@repo/model/service/model';
import { fakeModel } from '@repo/model/testing/model';
import { Effect, Layer } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

function postStudio(body: unknown) {
  return askStudioRoute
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
}

function run<A, E>(
  model: Layer.Layer<Model>,
  effect: Effect.Effect<A, E, Model | Layer.Success<ReturnType<typeof ChatTest>>>,
) {
  return Effect.runPromise(effect.pipe(Effect.provide(Layer.merge(ChatTest(), model))));
}

test('studio route accepts interview mode, returns validated updates, and refuses excessive coachGaps', async () => {
  const model = fakeModel();
  model.answer({
    json: {
      reply: 'Got it — what kind of engineering problems energize you most?',
      add: [],
      correct: [],
      job: { title: '', company: '' },
      updates: {
        howIWork: 'I ship small reversible changes.',
        targetProblems: '',
        careerDirection: '',
        workPace: '',
        targetStages: ['early'],
        priorities: ['work', 'growth', 'money'],
      },
    },
  });
  const ok = await run(
    model.layer,
    postStudio({
      mode: 'interview',
      coachGaps: ['Add metrics to Checkout'],
      profileContext: 'Headline: Engineer',
      message:
        'I ship small reversible changes, want early stage roles, and prioritize the work and career growth.',
      turns: [],
      jobs: [],
      details: [],
    }),
  );
  expect(ok.status).toBe(200);
  expect(ok.body).toEqual({
    reply: 'Got it — what kind of engineering problems energize you most?',
    add: [],
    correct: [],
    job: null,
    updates: {
      howIWork: 'I ship small reversible changes.',
      targetStages: ['early'],
      priorities: ['work', 'growth'],
    },
  });

  const tooMany = await run(
    model.layer,
    postStudio({
      mode: 'interview',
      coachGaps: Array.from({ length: studioChatLimits.coachGaps + 1 }, (_, i) => `Gap ${i + 1}`),
      message: 'Interview me.',
      turns: [],
      jobs: [],
      details: [],
    }),
  );
  expect(tooMany.status).toBe(400);
  expect(model.requests).toHaveLength(1);
});
