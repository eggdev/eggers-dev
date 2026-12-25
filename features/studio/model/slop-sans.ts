import type { Update } from '@repo/application/ui/update';
import { Effect, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

export const Message = UiSchema.TaggedEnum({
  Synced: { enabled: Schema.Boolean },
  Toggled: { enabled: Schema.Boolean },
});

export const definition = {
  name: 'SlopSansToggle',
  props: Schema.Struct({}),
  model: Schema.Struct({ enabled: Schema.Boolean }),
  message: Message,
};

const component = Component.define(definition);

const readActive = () =>
  typeof document !== 'undefined' && document.documentElement.dataset['slopSans'] === 'on';

const SetSlopSans = Command.make(
  'studio/SetSlopSans',
  {
    args: { enabled: Schema.Boolean },
  },
  ({ enabled }) =>
    Effect.sync(() => {
      if (typeof document !== 'undefined') {
        if (enabled) {
          document.documentElement.dataset['slopSans'] = 'on';
        } else {
          delete document.documentElement.dataset['slopSans'];
        }
      }
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('eggers-dev:slop-sans', { detail: enabled }));
      }
    }),
);

export const logic = {
  init: component.init(() => ({ enabled: false })),
  subscriptions: component.subscriptions(() => [
    Subscription.make('slop-sans-state', 'init', () =>
      Stream.fromEffect(Effect.sync(() => Message.Synced({ enabled: readActive() }))),
    ),
  ]),
  update: {
    Synced: ($: Update<typeof component>, { enabled }: typeof Message.cases.Synced.Type) =>
      $.evolve({ enabled }),

    Toggled: ($: Update<typeof component>, { enabled }: typeof Message.cases.Toggled.Type) =>
      $.evolve({ enabled }).run(SetSlopSans.make({ enabled }).pipe(Command.asNoop)),
  },
};
