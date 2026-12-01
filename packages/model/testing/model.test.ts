import { expect, test } from 'bun:test';

import { Model } from '@repo/model/service/model';
import { fakeModel } from '@repo/model/testing/model';
import { Effect, Stream } from 'effect';

const talk = {
  instructions: 'Answer.',
  context: 'Context.',
  turns: [],
  said: 'Hello?',
  maxTokens: 100,
  effort: 'low',
} as const;

const collect = (model: ReturnType<typeof fakeModel>) =>
  Effect.runPromise(
    Effect.gen(function* () {
      return yield* Effect.result(Stream.runCollect((yield* Model).chat(talk)));
    }).pipe(Effect.provide(model.layer)),
  );

test('the fake streams a scripted reply in pieces that join to the text, and keeps the talk', async () => {
  const model = fakeModel();
  model.answer({ text: 'I led the move to the new queue.' });
  const outcome = await collect(model);
  expect(outcome._tag).toBe('Success');
  const pieces = outcome._tag === 'Success' ? [...outcome.success] : [];
  expect(pieces.length).toBeGreaterThan(1);
  expect(pieces.join('')).toBe('I led the move to the new queue.');
  expect(model.chats).toHaveLength(1);
});

test('the fake fails a reply after its text, and fails a talk past the end of its script', async () => {
  const model = fakeModel();
  model.answer({ text: 'I led', failsWith: 'too-long' });
  expect(await collect(model)).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'too-long' },
  });
  expect(await collect(model)).toMatchObject({
    _tag: 'Failure',
    failure: { problem: 'unreadable' },
  });
});
