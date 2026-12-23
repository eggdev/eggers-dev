import * as Shared from '@features/studio/model/bank-screen';
import type { Update } from '@repo/application/ui/update';
import * as Checks from '@repo/bank/contract/checks';
import * as Credentials from '@repo/bank/contract/credentials';
import * as BankUi from '@repo/bank/ui/bank';
import * as Client from '@repo/sync/ui/client';
import { Effect, Layer, Schema, Stream } from 'effect';
import { SecureRandom } from 'effect/crypto';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

const schoolField = Schema.Literals(['school', 'degree', 'field', 'start', 'end', 'honors']);
const certificationField = Schema.Literals(['name', 'issuer', 'year', 'expires', 'link']);
const credentialKind = Schema.Literals(['education', 'certification']);
const Change = UiSchema.TaggedEnum({
  Added: { kind: credentialKind },
  SchoolEdited: { id: Schema.String, field: schoolField, value: Schema.String },
  CertificationEdited: { id: Schema.String, field: certificationField, value: Schema.String },
  Deleted: { kind: credentialKind, id: Schema.String },
});

export function credentialValue(
  change: typeof Change.cases.SchoolEdited.Type | typeof Change.cases.CertificationEdited.Type,
  school?: Credentials.Education,
) {
  const { field } = change;
  const value = change.value.trim();
  const problemOf = {
    start: () =>
      Checks.monthProblem(value) ?? Checks.datesProblem({ start: value, end: school?.end ?? '' }),
    end: () =>
      Checks.monthProblem(value) ?? Checks.datesProblem({ start: school?.start ?? '', end: value }),
    year: () => Checks.yearProblem(value),
    expires: () => Checks.monthProblem(value),
    link: () => Checks.linkProblem(value),
  };
  const problem =
    field in problemOf
      ? Object.entries(problemOf).find(([key]) => key === field)?.[1]()
      : undefined;
  return { problem, value: field === 'link' ? (Checks.linkOf(value) ?? value) : value };
}

export class EditCredential extends Command.Service<EditCredential>()(
  'Studio/Bank/EditCredential',
  {
    args: { change: Change },
    success: Schema.NullOr(Schema.String),
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(Client.ClientSync, (pool) =>
      Effect.fn('Studio.Bank.editCredential')(function* ({ change }) {
        const at = yield* Shared.timestamp;
        const write = Change.match(change, {
          Added: ({ kind }) => {
            const id = SecureRandom.uuidV4Unsafe();
            return kind === 'education'
              ? BankUi.runBankCommand(Credentials.addEducation, { id, at })
              : BankUi.runBankCommand(Credentials.addCertification, { id, at });
          },
          SchoolEdited: ({ id, field, value }) =>
            BankUi.runBankCommand(Credentials.editEducation, { id, at, [field]: value }),
          CertificationEdited: ({ id, field, value }) =>
            BankUi.runBankCommand(Credentials.editCertification, { id, at, [field]: value }),
          Deleted: ({ kind, id }) =>
            kind === 'education'
              ? BankUi.runBankCommand(Credentials.deleteEducation, { id })
              : BankUi.runBankCommand(Credentials.deleteCertification, { id }),
        });
        return yield* Effect.provideService(Shared.acknowledged(write), Client.ClientSync, pool);
      }),
    ),
  );
}

export const Message = UiSchema.TaggedEnum({
  Hydrated: { hydrated: Schema.Boolean },
  Loaded: { credentials: Shared.credentialsSnapshot },
  Changed: { change: Change },
  ChangedPrivacy: { kind: credentialKind, id: Schema.String, value: Schema.Boolean },
  ToggledAllEducation: {},
  ToggledAllCertifications: {},
  Saved: { error: Schema.NullOr(Schema.String) },
});
export const definition = {
  restore: false,
  name: 'CredentialsScreen',
  props: Schema.Struct({ pulseVersion: Schema.Int }),
  model: Schema.Struct({
    hydrated: Schema.Boolean,
    credentials: Schema.NullOr(Shared.credentialsSnapshot),
    showAllEducation: Schema.Boolean,
    showAllCertifications: Schema.Boolean,
    edited: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    fieldErrors: Schema.Record(Schema.String, Schema.String),
  }),
  message: Message,
} satisfies globalThis.Record<string, unknown> & { readonly restore: false };
const Screen = Component.define(definition);
export { Change };

export const logic = {
  init: Screen.init(() => ({
    hydrated: false,
    credentials: null,
    showAllEducation: false,
    showAllCertifications: false,
    edited: false,
    error: null,
    fieldErrors: {},
  })),
  update: {
    Hydrated: ($: Update<typeof Screen>, { hydrated }: typeof Message.cases.Hydrated.Type) =>
      $.evolve({ hydrated }),
    Loaded: ($: Update<typeof Screen>, { credentials }: typeof Message.cases.Loaded.Type) =>
      $.evolve({ credentials }),
    ToggledAllEducation: ($: Update<typeof Screen>) =>
      $.evolve({ showAllEducation: (open) => !open }),
    ToggledAllCertifications: ($: Update<typeof Screen>) =>
      $.evolve({ showAllCertifications: (open) => !open }),
    Changed: ($: Update<typeof Screen>, { change }: typeof Message.cases.Changed.Type) => {
      const fieldErrors = { ...$.model.fieldErrors };
      let normalized = change;
      if (Change.is('SchoolEdited')(change) || Change.is('CertificationEdited')(change)) {
        const key = `${change.id}-${change.field}`;
        const school = $.model.credentials?.education.find((item) => item.id === change.id);
        const { problem, value } = credentialValue(change, school);
        if (problem) {
          fieldErrors[key] = problem;
          return $.evolve({ fieldErrors });
        }
        fieldErrors[key] = '';
        normalized = { ...change, value };
      }
      return $.evolve({
        edited: true,
        error: null,
        fieldErrors,
        showAllEducation:
          Change.is('Added')(change) && change.kind === 'education'
            ? true
            : $.model.showAllEducation,
        showAllCertifications:
          Change.is('Added')(change) && change.kind === 'certification'
            ? true
            : $.model.showAllCertifications,
      }).run(
        EditCredential.make({ change: normalized }).pipe(
          Command.map((error) => Message.Saved({ error })),
        ),
      );
    },
    ChangedPrivacy: (
      $: Update<typeof Screen>,
      { kind, id, value }: typeof Message.cases.ChangedPrivacy.Type,
    ) =>
      $.evolve({ edited: true, error: null }).run(
        Shared.BankPrivacy.make({ record: kind, id, private: value }).pipe(
          Command.map((error) => Message.Saved({ error })),
        ),
      ),
    Saved: ($: Update<typeof Screen>, { error }: typeof Message.cases.Saved.Type) =>
      error ? $.evolve({ error }) : $,
  },
  subscriptions: () => [
    Subscription.make(
      'bank-credentials-hydrated',
      Stream.map(Client.isHydrated, (hydrated) => Message.Hydrated({ hydrated })),
    ),
    Subscription.make(
      'bank-credential-list',
      Stream.map(BankUi.credentials, (credentials) => Message.Loaded({ credentials })),
    ),
  ],
};

export const layers = Layer.mergeAll(EditCredential.layer, Shared.bankPrivacyLayer);
