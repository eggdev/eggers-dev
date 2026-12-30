import type { Update } from '@repo/application/ui/update';
import * as Sanitize from '@repo/references/contract/sanitize';
import { Effect, Queue, Schema, Stream } from 'effect';
import { Component, Subscription, UiSchema } from 'effect/ui';

const PublicReferenceSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  title: Schema.String,
  employer: Schema.String,
});
export type PublicReferenceItem = typeof PublicReferenceSchema.Type;

export const PublicReferencesPageSchema = Schema.Struct({
  ownerName: Schema.String,
  ownerFirst: Schema.String,
  references: Schema.Array(PublicReferenceSchema),
});
export type PublicReferencesPage = typeof PublicReferencesPageSchema.Type;

export type IntroRequestPayload = {
  readonly referenceId: string;
  readonly requesterName: string;
  readonly requesterEmail: string;
  readonly requesterCompanyRole?: string | undefined;
  readonly contextMessage?: string | undefined;
};

export type IntroRequestOutcome =
  | { readonly ok: true; readonly id: string; readonly status: 'pending' }
  | { readonly ok: false; readonly reason: string };

export type SubmitIntroRequest = (payload: IntroRequestPayload) => Promise<IntroRequestOutcome>;

const PendingSubmission = Schema.Struct({
  referenceId: Schema.String,
  requesterName: Schema.String,
  requesterEmail: Schema.String,
  requesterCompanyRole: Schema.String,
  contextMessage: Schema.String,
  attempt: Schema.Int,
});

export const ReferencesMessage = UiSchema.TaggedEnum({
  FormOpened: { referenceId: Schema.String },
  FormClosed: {},
  NameChanged: { value: Schema.String },
  EmailChanged: { value: Schema.String },
  CompanyRoleChanged: { value: Schema.String },
  ContextChanged: { value: Schema.String },
  SubmitRequested: {},
  RequestSucceeded: { referenceId: Schema.String },
  RequestFailed: { reason: Schema.String },
});
export type ReferencesMessage = typeof ReferencesMessage.Type;

export const definition = {
  name: 'PublicReferencesIsland',
  props: Schema.Struct({ page: PublicReferencesPageSchema }),
  model: Schema.Struct({
    page: PublicReferencesPageSchema,
    activeReferenceId: Schema.NullOr(Schema.String),
    requesterName: Schema.String,
    requesterEmail: Schema.String,
    requesterCompanyRole: Schema.String,
    contextMessage: Schema.String,
    formError: Schema.String,
    submittedIds: Schema.Array(Schema.String),
    pending: Schema.NullOr(PendingSubmission),
    attemptCounter: Schema.Int,
  }),
  message: ReferencesMessage,
};

const component = Component.define(definition);

function sendRequest(
  submitRequest: SubmitIntroRequest,
  pending: typeof PendingSubmission.Type,
): Stream.Stream<ReferencesMessage> {
  return Stream.callback<ReferencesMessage>((queue) =>
    Effect.gen(function* () {
      let closed = false;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          closed = true;
        }),
      );
      const run = async () => {
        const outcome = await submitRequest({
          referenceId: pending.referenceId,
          requesterName: pending.requesterName,
          requesterEmail: pending.requesterEmail,
          requesterCompanyRole: pending.requesterCompanyRole || undefined,
          contextMessage: pending.contextMessage || undefined,
        });
        if (closed) {
          return;
        }
        closed = true;
        Queue.offerUnsafe(
          queue,
          outcome.ok
            ? ReferencesMessage.RequestSucceeded({ referenceId: pending.referenceId })
            : ReferencesMessage.RequestFailed({ reason: outcome.reason }),
        );
        Queue.endUnsafe(queue);
      };
      void run();
    }),
  );
}

export function makePublicReferencesLogic(submitRequest: SubmitIntroRequest) {
  return {
    init: component.init(({ props }) => ({
      page: props.page,
      activeReferenceId: null,
      requesterName: '',
      requesterEmail: '',
      requesterCompanyRole: '',
      contextMessage: '',
      formError: '',
      submittedIds: [],
      pending: null,
      attemptCounter: 0,
    })),
    update: {
      FormOpened: (
        $: Update<typeof component>,
        { referenceId }: typeof ReferencesMessage.cases.FormOpened.Type,
      ) => {
        if ($.model.pending !== null) {
          return $;
        }
        return $.evolve({
          activeReferenceId: referenceId,
          formError: '',
        });
      },
      FormClosed: ($: Update<typeof component>) => {
        if ($.model.pending !== null) {
          return $;
        }
        return $.evolve({
          activeReferenceId: null,
          formError: '',
        });
      },
      NameChanged: (
        $: Update<typeof component>,
        { value }: typeof ReferencesMessage.cases.NameChanged.Type,
      ) => $.evolve({ requesterName: value, formError: '' }),
      EmailChanged: (
        $: Update<typeof component>,
        { value }: typeof ReferencesMessage.cases.EmailChanged.Type,
      ) => $.evolve({ requesterEmail: value, formError: '' }),
      CompanyRoleChanged: (
        $: Update<typeof component>,
        { value }: typeof ReferencesMessage.cases.CompanyRoleChanged.Type,
      ) => $.evolve({ requesterCompanyRole: value, formError: '' }),
      ContextChanged: (
        $: Update<typeof component>,
        { value }: typeof ReferencesMessage.cases.ContextChanged.Type,
      ) => $.evolve({ contextMessage: value, formError: '' }),
      SubmitRequested: ($: Update<typeof component>) => {
        if ($.model.pending !== null || !$.model.activeReferenceId) {
          return $;
        }
        const checked = Sanitize.validateIntroRequest({
          referenceId: $.model.activeReferenceId,
          requesterName: $.model.requesterName,
          requesterEmail: $.model.requesterEmail,
          requesterCompanyRole: $.model.requesterCompanyRole,
          contextMessage: $.model.contextMessage,
        });
        if (!checked.ok) {
          return $.evolve({ formError: checked.problem });
        }
        const attempt = $.model.attemptCounter + 1;
        return $.evolve({
          formError: '',
          attemptCounter: attempt,
          pending: {
            referenceId: checked.value.referenceId,
            requesterName: checked.value.requesterName,
            requesterEmail: checked.value.requesterEmail,
            requesterCompanyRole: checked.value.requesterCompanyRole,
            contextMessage: checked.value.contextMessage,
            attempt,
          },
        });
      },
      RequestSucceeded: (
        $: Update<typeof component>,
        { referenceId }: typeof ReferencesMessage.cases.RequestSucceeded.Type,
      ) =>
        $.evolve({
          pending: null,
          activeReferenceId: null,
          requesterName: '',
          requesterEmail: '',
          requesterCompanyRole: '',
          contextMessage: '',
          formError: '',
          submittedIds: $.model.submittedIds.includes(referenceId)
            ? $.model.submittedIds
            : [...$.model.submittedIds, referenceId],
        }),
      RequestFailed: (
        $: Update<typeof component>,
        { reason }: typeof ReferencesMessage.cases.RequestFailed.Type,
      ) =>
        $.evolve({
          pending: null,
          formError: reason,
        }),
    },
    subscriptions: component.subscriptions(({ model }) => {
      if (!model.pending) {
        return [];
      }
      return [
        Subscription.make(
          `public-ref-intro-${model.pending.attempt}`,
          sendRequest(submitRequest, model.pending),
        ),
      ];
    }),
  };
}
