import type { BrowserSessionStorage } from '@features/public-page/model/public-chat-screen';
import type { Update } from '@repo/application/ui/update';
import * as Sanitize from '@repo/references/contract/sanitize';
import { Effect, Option, Queue, Schema, Stream } from 'effect';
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

const InvalidField = Schema.Literals(['', 'name', 'email', 'role', 'context']);
export type InvalidField = typeof InvalidField.Type;

const PendingSubmission = Schema.Struct({
  referenceId: Schema.String,
  requesterName: Schema.String,
  requesterEmail: Schema.String,
  requesterCompanyRole: Schema.String,
  contextMessage: Schema.String,
  attempt: Schema.Int,
});

const PersistedReferencesState = Schema.Struct({
  submittedIds: Schema.Array(Schema.String),
  activeReferenceId: Schema.NullOr(Schema.String),
  draftReferenceId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  requesterName: Schema.String,
  requesterEmail: Schema.String,
  requesterCompanyRole: Schema.String,
  contextMessage: Schema.String,
});
type PersistedReferencesState = typeof PersistedReferencesState.Type;

const safeStorageRead = Option.liftThrowable((storage: BrowserSessionStorage) => storage.read());
const safeStorageWrite = Option.liftThrowable(
  (storage: BrowserSessionStorage, serialized: string) => {
    storage.write(serialized);
  },
);

function readPersistedReferences(
  storage: BrowserSessionStorage | undefined,
): PersistedReferencesState {
  const empty: PersistedReferencesState = {
    submittedIds: [],
    activeReferenceId: null,
    draftReferenceId: null,
    requesterName: '',
    requesterEmail: '',
    requesterCompanyRole: '',
    contextMessage: '',
  };
  if (!storage) {
    return empty;
  }
  const rawOption = safeStorageRead(storage);
  const raw = Option.isSome(rawOption) ? rawOption.value : null;
  if (!raw) {
    return empty;
  }
  const decoded = Schema.decodeUnknownOption(Schema.fromJsonString(PersistedReferencesState))(raw);
  if (Option.isNone(decoded)) {
    return empty;
  }
  const rawDraftRef = decoded.value.draftReferenceId ?? decoded.value.activeReferenceId;
  return {
    submittedIds: decoded.value.submittedIds.slice(0, 100),
    activeReferenceId:
      decoded.value.activeReferenceId === null
        ? null
        : decoded.value.activeReferenceId.slice(0, 120),
    draftReferenceId: rawDraftRef === null ? null : rawDraftRef.slice(0, 120),
    requesterName: decoded.value.requesterName.slice(0, Sanitize.referencesLimits.requesterName),
    requesterEmail: decoded.value.requesterEmail.slice(0, Sanitize.referencesLimits.email),
    requesterCompanyRole: decoded.value.requesterCompanyRole.slice(
      0,
      Sanitize.referencesLimits.companyRole,
    ),
    contextMessage: decoded.value.contextMessage.slice(0, Sanitize.referencesLimits.contextMessage),
  };
}

function writePersistedReferences(
  storage: BrowserSessionStorage | undefined,
  state: PersistedReferencesState,
): void {
  if (!storage) {
    return;
  }
  safeStorageWrite(storage, JSON.stringify(state));
}

function focusIntroToggle(referenceId: string): void {
  if (typeof globalThis.requestAnimationFrame !== 'function') {
    return;
  }
  globalThis.requestAnimationFrame(() => {
    globalThis.document
      ?.querySelector<HTMLButtonElement>(`[data-intro-toggle="${referenceId}"]`)
      ?.focus({ preventScroll: true });
  });
}

function detectInvalidField(problem: string): InvalidField {
  if (problem.includes('email')) {
    return 'email';
  }
  if (problem.includes('name')) {
    return 'name';
  }
  if (problem.includes('company or role')) {
    return 'role';
  }
  if (problem.includes('note')) {
    return 'context';
  }
  return '';
}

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
    draftReferenceId: Schema.NullOr(Schema.String),
    requesterName: Schema.String,
    requesterEmail: Schema.String,
    requesterCompanyRole: Schema.String,
    contextMessage: Schema.String,
    formError: Schema.String,
    invalidField: InvalidField,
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

export function makePublicReferencesLogic(
  submitRequest: SubmitIntroRequest,
  storage?: BrowserSessionStorage,
) {
  return {
    init: component.init(({ props }) => {
      const restored = readPersistedReferences(storage);
      const isSelectable = (id: string | null | undefined): id is string =>
        typeof id === 'string' &&
        !restored.submittedIds.includes(id) &&
        props.page.references.some((ref) => ref.id === id);
      const activeReferenceId = isSelectable(restored.activeReferenceId)
        ? restored.activeReferenceId
        : null;
      const draftReferenceId = isSelectable(restored.draftReferenceId)
        ? restored.draftReferenceId
        : activeReferenceId;
      return {
        page: props.page,
        activeReferenceId,
        draftReferenceId,
        requesterName: restored.requesterName,
        requesterEmail: restored.requesterEmail,
        requesterCompanyRole: restored.requesterCompanyRole,
        contextMessage: draftReferenceId ? restored.contextMessage : '',
        formError: '',
        invalidField: '',
        submittedIds: restored.submittedIds,
        pending: null,
        attemptCounter: 0,
      };
    }),
    update: {
      FormOpened: (
        $: Update<typeof component>,
        { referenceId }: typeof ReferencesMessage.cases.FormOpened.Type,
      ) => {
        if ($.model.pending !== null) {
          return $;
        }
        const contextMessage =
          $.model.draftReferenceId === referenceId ? $.model.contextMessage : '';
        writePersistedReferences(storage, {
          submittedIds: $.model.submittedIds,
          activeReferenceId: referenceId,
          draftReferenceId: referenceId,
          requesterName: $.model.requesterName,
          requesterEmail: $.model.requesterEmail,
          requesterCompanyRole: $.model.requesterCompanyRole,
          contextMessage,
        });
        return $.evolve({
          activeReferenceId: referenceId,
          draftReferenceId: referenceId,
          contextMessage,
          formError: '',
          invalidField: '',
        });
      },
      FormClosed: ($: Update<typeof component>) => {
        if ($.model.pending !== null) {
          return $;
        }
        const closingId = $.model.activeReferenceId;
        writePersistedReferences(storage, {
          submittedIds: $.model.submittedIds,
          activeReferenceId: null,
          draftReferenceId: $.model.draftReferenceId,
          requesterName: $.model.requesterName,
          requesterEmail: $.model.requesterEmail,
          requesterCompanyRole: $.model.requesterCompanyRole,
          contextMessage: $.model.contextMessage,
        });
        if (closingId !== null) {
          focusIntroToggle(closingId);
        }
        return $.evolve({
          activeReferenceId: null,
          formError: '',
          invalidField: '',
        });
      },
      NameChanged: (
        $: Update<typeof component>,
        { value }: typeof ReferencesMessage.cases.NameChanged.Type,
      ) => {
        writePersistedReferences(storage, {
          submittedIds: $.model.submittedIds,
          activeReferenceId: $.model.activeReferenceId,
          draftReferenceId: $.model.draftReferenceId,
          requesterName: value,
          requesterEmail: $.model.requesterEmail,
          requesterCompanyRole: $.model.requesterCompanyRole,
          contextMessage: $.model.contextMessage,
        });
        return $.evolve({
          requesterName: value,
          formError: '',
          invalidField: $.model.invalidField === 'name' ? '' : $.model.invalidField,
        });
      },
      EmailChanged: (
        $: Update<typeof component>,
        { value }: typeof ReferencesMessage.cases.EmailChanged.Type,
      ) => {
        writePersistedReferences(storage, {
          submittedIds: $.model.submittedIds,
          activeReferenceId: $.model.activeReferenceId,
          draftReferenceId: $.model.draftReferenceId,
          requesterName: $.model.requesterName,
          requesterEmail: value,
          requesterCompanyRole: $.model.requesterCompanyRole,
          contextMessage: $.model.contextMessage,
        });
        return $.evolve({
          requesterEmail: value,
          formError: '',
          invalidField: $.model.invalidField === 'email' ? '' : $.model.invalidField,
        });
      },
      CompanyRoleChanged: (
        $: Update<typeof component>,
        { value }: typeof ReferencesMessage.cases.CompanyRoleChanged.Type,
      ) => {
        writePersistedReferences(storage, {
          submittedIds: $.model.submittedIds,
          activeReferenceId: $.model.activeReferenceId,
          draftReferenceId: $.model.draftReferenceId,
          requesterName: $.model.requesterName,
          requesterEmail: $.model.requesterEmail,
          requesterCompanyRole: value,
          contextMessage: $.model.contextMessage,
        });
        return $.evolve({
          requesterCompanyRole: value,
          formError: '',
          invalidField: $.model.invalidField === 'role' ? '' : $.model.invalidField,
        });
      },
      ContextChanged: (
        $: Update<typeof component>,
        { value }: typeof ReferencesMessage.cases.ContextChanged.Type,
      ) => {
        const draftReferenceId = $.model.activeReferenceId ?? $.model.draftReferenceId;
        writePersistedReferences(storage, {
          submittedIds: $.model.submittedIds,
          activeReferenceId: $.model.activeReferenceId,
          draftReferenceId,
          requesterName: $.model.requesterName,
          requesterEmail: $.model.requesterEmail,
          requesterCompanyRole: $.model.requesterCompanyRole,
          contextMessage: value,
        });
        return $.evolve({
          draftReferenceId,
          contextMessage: value,
          formError: '',
          invalidField: $.model.invalidField === 'context' ? '' : $.model.invalidField,
        });
      },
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
          return $.evolve({
            formError: checked.problem,
            invalidField: detectInvalidField(checked.problem),
          });
        }
        const attempt = $.model.attemptCounter + 1;
        return $.evolve({
          formError: '',
          invalidField: '',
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
      ) => {
        const submittedIds = $.model.submittedIds.includes(referenceId)
          ? $.model.submittedIds
          : [...$.model.submittedIds, referenceId];
        writePersistedReferences(storage, {
          submittedIds,
          activeReferenceId: null,
          draftReferenceId: null,
          requesterName: $.model.requesterName,
          requesterEmail: $.model.requesterEmail,
          requesterCompanyRole: $.model.requesterCompanyRole,
          contextMessage: '',
        });
        return $.evolve({
          pending: null,
          activeReferenceId: null,
          draftReferenceId: null,
          contextMessage: '',
          formError: '',
          invalidField: '',
          submittedIds,
        });
      },
      RequestFailed: (
        $: Update<typeof component>,
        { reason }: typeof ReferencesMessage.cases.RequestFailed.Type,
      ) =>
        $.evolve({
          pending: null,
          formError: reason,
          invalidField: '',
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
