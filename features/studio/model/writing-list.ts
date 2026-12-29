import * as Read from '@features/studio/model/writing-read';
import type { Update } from '@repo/application/ui/update';
import { Effect, Schema, Stream } from 'effect';
import { Component, Subscription, UiSchema } from 'effect/ui';

export const Message = UiSchema.TaggedEnum({
  Loaded: { posts: Schema.Array(Read.postSummary) },
  Failed: {},
  Retry: {},
});

export const definition = {
  name: 'StudioWriting',
  props: Schema.Struct({}),
  model: Schema.Struct({
    posts: Schema.NullOr(Schema.Array(Read.postSummary)),
    failed: Schema.Boolean,
    attempt: Schema.Int,
  }),
  message: Message,
};
const Screen = Component.define(definition);

export const logic = {
  init: Screen.init(() => ({ posts: null, failed: false, attempt: 0 })),
  subscriptions: Screen.subscriptions(({ model }) => [
    Subscription.make('writing-list', model.attempt, () =>
      Stream.fromEffect(
        Read.readPosts.pipe(
          Effect.match({
            onSuccess: Message.Loaded,
            onFailure: () => Message.Failed(),
          }),
        ),
      ),
    ),
  ]),
  update: {
    Loaded: ($: Update<typeof Screen>, { posts }: typeof Message.cases.Loaded.Type) =>
      $.evolve({ posts, failed: false }),
    Failed: ($: Update<typeof Screen>) => $.evolve({ failed: true }),
    Retry: ($: Update<typeof Screen>) => $.evolve({ failed: false, attempt: $.model.attempt + 1 }),
  },
};
