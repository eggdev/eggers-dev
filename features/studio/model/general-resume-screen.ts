import type { Update } from '@repo/application/ui/update';
import * as StudioQuery from '@repo/jobs/types/studio-query';
import * as JobsHttp from '@repo/jobs/ui/http';
import { Effect, Schema, Stream } from 'effect';
import { Component, Head, Subscription, UiSchema } from 'effect/ui';

const readiness = StudioQuery.generalResume.fields.bank;

export const Message = UiSchema.TaggedEnum({
  ReadinessChanged: { bank: readiness },
  ReadinessFailed: { error: Schema.String },
  RetryReadiness: {},
});

export const definition = {
  name: 'GeneralResumeScreen',
  props: Schema.Struct({ pulseVersion: Schema.Int }),
  model: Schema.Struct({ bank: Schema.NullOr(readiness), error: Schema.String, retry: Schema.Int }),
  message: Message,
};

const component = Component.define(definition);

export const logic = {
  init: component.init(() => ({ bank: null, error: '', retry: 0 })),
  head: () => [Head.title('General resume')],
  subscriptions: component.subscriptions(({ props, model }) => [
    Subscription.make('general-resume-readiness', [props.pulseVersion, model.retry], () =>
      Stream.fromEffect(
        JobsHttp.queryGeneralResume.pipe(
          Effect.match({
            onSuccess: ({ bank }) => Message.ReadinessChanged({ bank }),
            onFailure: ({ message }) => Message.ReadinessFailed({ error: message }),
          }),
        ),
      ),
    ),
  ]),
  update: {
    ReadinessChanged: (
      $: Update<typeof component>,
      { bank }: typeof Message.cases.ReadinessChanged.Type,
    ) => $.evolve({ bank, error: '' }),

    ReadinessFailed: (
      $: Update<typeof component>,
      { error }: typeof Message.cases.ReadinessFailed.Type,
    ) => $.evolve({ error }),

    RetryReadiness: ($: Update<typeof component>) => $.evolve({ error: '', retry: (n) => n + 1 }),
  },
};
