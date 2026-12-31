import * as Studio from '@features/studio/gate';
import * as Shared from '@features/studio/model/bank-screen';
import * as Blank from '@features/studio/model/blank-records';
import type { Update } from '@repo/application/ui/update';
import * as Bank from '@repo/bank/contract/bank';
import * as Checks from '@repo/bank/contract/checks';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as BankUi from '@repo/bank/ui/bank';
import * as Client from '@repo/sync/ui/client';
import { Effect, Layer, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

const textField = Schema.Literals([
  'employer',
  'title',
  'standardTitle',
  'location',
  'legalName',
  'website',
  'start',
  'end',
]);
const resumeValues = Schema.Literals(['', 'primary', 'concurrent', 'early', 'omit']);
const Change = UiSchema.TaggedEnum({
  Text: { field: textField, value: Schema.String },
  Kind: { kind: Schema.Literals(RoleKind.roleKinds) },
  Resume: { value: resumeValues },
  Removed: {},
});

export function roleEdit(role: Bank.Role, field: typeof textField.Type, raw: string) {
  const value = raw.trim();
  const kind = RoleKind.roleKindOf(role);
  const problems = {
    website: () => Checks.roleWebsiteProblem(value, kind),
    start: () => Checks.monthProblem(value) ?? Checks.datesProblem({ start: value, end: role.end }),
    end: () => Checks.monthProblem(value) ?? Checks.datesProblem({ start: role.start, end: value }),
  };
  const problem =
    field === 'website' || field === 'start' || field === 'end' ? problems[field]() : undefined;
  return {
    value: field === 'website' ? (Checks.roleWebsiteOf(value, kind) ?? value) : value,
    problem,
  };
}

class ChangeRole extends Command.Service<ChangeRole>()('Studio/Bank/ChangeRole', {
  args: { id: Schema.String, change: Change },
  success: Schema.NullOr(Schema.String),
}) {
  static readonly layer = this.toLayer(
    Effect.map(Client.ClientSync, (pool) =>
      Effect.fn('Studio.Bank.changeRole')(function* ({ id, change }) {
        Blank.markTouched(id);
        const at = yield* Shared.timestamp;
        const write = Change.match(change, {
          Text: ({ field, value }) =>
            BankUi.runBankCommand(Bank.editRole, { id, at, [field]: value }),
          Kind: ({ kind }) => BankUi.runBankCommand(Bank.editRole, { id, at, kind }),
          Resume: ({ value }) =>
            BankUi.runBankCommand(Bank.editRole, { id, at, resumeRole: value }),
          Removed: () => BankUi.runBankCommand(Bank.deleteRole, { id }),
        });
        if (Change.is('Removed')(change)) {
          yield* Effect.provideService(write, Client.ClientSync, pool);
          return null;
        }
        return yield* Effect.provideService(Shared.acknowledged(write), Client.ClientSync, pool);
      }),
    ),
  );
}
export { ChangeRole };

const technologies = Schema.Array(Schema.declare(Bank.technologyRecord.is));
export const Message = UiSchema.TaggedEnum({
  Hydrated: { hydrated: Schema.Boolean },
  Loaded: { tree: Shared.bankTree, discarded: Schema.Boolean },
  TechnologiesLoaded: { technologies },
  Edited: { field: textField, value: Schema.String },
  FieldDirty: { id: Schema.String, dirty: Schema.Boolean },
  ChangedKind: { side: Schema.Boolean },
  ChangedCurrent: { current: Schema.Boolean },
  ChangedResume: { value: Schema.String },
  ChangedPrivacy: { value: Schema.Boolean },
  ClickedAdd: {},
  Added: { href: Schema.NullOr(Schema.String) },
  ClickedDelete: {},
  Deleted: {},
  Saved: { error: Schema.NullOr(Schema.String) },
});
export const definition = {
  restore: false,
  name: 'RoleScreen',
  props: Schema.Struct({ roleId: Schema.String, pulseVersion: Schema.Int }),
  model: Schema.Struct({
    hydrated: Schema.Boolean,
    tree: Schema.NullOr(Shared.bankTree),
    discarded: Schema.Boolean,
    technologies,
    edited: Schema.Boolean,
    dirtyFields: Schema.Array(Schema.String),
    showEnd: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    fieldErrors: Schema.Record(Schema.String, Schema.String),
  }),
  message: Message,
} satisfies globalThis.Record<string, unknown> & { readonly restore: false };
const Role = Component.define(definition);
function changeRole($: Update<typeof Role>, change: typeof Change.Type) {
  return $.evolve({ edited: true, error: null }).run(
    ChangeRole.make({ id: $.props.roleId, change }).pipe(
      Command.map((error) => Message.Saved({ error })),
    ),
  );
}

const isResumeValue = Schema.is(resumeValues);

const updateDirtyFields = (fields: ReadonlyArray<string>, id: string, dirty: boolean) => {
  if (!dirty) {
    return fields.filter((item) => item !== id);
  }
  return fields.includes(id) ? fields : [...fields, id];
};

export const logic = {
  init: Role.init(() => ({
    hydrated: false,
    tree: null,
    discarded: false,
    technologies: [],
    edited: false,
    dirtyFields: [],
    showEnd: false,
    error: null,
    fieldErrors: {},
  })),
  update: {
    Hydrated: ($: Update<typeof Role>, { hydrated }: typeof Message.cases.Hydrated.Type) =>
      $.evolve({ hydrated }),
    Loaded: ($: Update<typeof Role>, { tree, discarded }: typeof Message.cases.Loaded.Type) =>
      $.evolve({ tree, discarded }),
    TechnologiesLoaded: (
      $: Update<typeof Role>,
      values: typeof Message.cases.TechnologiesLoaded.Type,
    ) => $.evolve(values),
    FieldDirty: ($: Update<typeof Role>, { id, dirty }: typeof Message.cases.FieldDirty.Type) =>
      $.evolve({ dirtyFields: (fields) => updateDirtyFields(fields, id, dirty) }),
    Edited: ($: Update<typeof Role>, { field, value }: typeof Message.cases.Edited.Type) => {
      const role = $.model.tree?.roles.find((item) => item.role.id === $.props.roleId)?.role;
      const dirtyFields = $.model.dirtyFields.filter((item) => item !== `role-${field}`);
      if (!role) {
        return $.evolve({ dirtyFields });
      }
      const result = roleEdit(role, field, value);
      const fieldErrors = { ...$.model.fieldErrors };
      if (result.problem) {
        fieldErrors[field] = result.problem;
        return $.evolve({ fieldErrors, dirtyFields });
      }
      fieldErrors[field] = '';
      return $.combine(
        (next) => next.evolve({ fieldErrors, dirtyFields }),
        (next) => changeRole(next, Change.Text({ field, value: result.value })),
      );
    },
    ChangedKind: ($: Update<typeof Role>, { side }: typeof Message.cases.ChangedKind.Type) =>
      changeRole($, Change.Kind({ kind: side ? 'side' : 'job' })),
    ChangedCurrent: (
      $: Update<typeof Role>,
      { current }: typeof Message.cases.ChangedCurrent.Type,
    ) =>
      $.combine(
        (next) => next.evolve({ showEnd: !current }),
        (next) => (current ? changeRole(next, Change.Text({ field: 'end', value: '' })) : next),
      ),
    ChangedResume: ($: Update<typeof Role>, { value }: typeof Message.cases.ChangedResume.Type) =>
      isResumeValue(value) ? changeRole($, Change.Resume({ value })) : $,
    ChangedPrivacy: ($: Update<typeof Role>, { value }: typeof Message.cases.ChangedPrivacy.Type) =>
      $.evolve({ edited: true, error: null }).run(
        Shared.BankPrivacy.make({ record: 'role', id: $.props.roleId, private: value }).pipe(
          Command.map((error) => Message.Saved({ error })),
        ),
      ),
    ClickedAdd: ($: Update<typeof Role>) =>
      $.run(
        Shared.AddBankRecord.make({ roleId: $.props.roleId, kind: 'project' }).pipe(
          Command.map((href) => Message.Added({ href })),
        ),
      ),
    Added: ($: Update<typeof Role>, { href }: typeof Message.cases.Added.Type) =>
      href
        ? $.run(Shared.BankNavigate.make({ href }).pipe(Command.asNoop))
        : $.evolve({ error: 'The project was not added. Try again.' }),
    ClickedDelete: ($: Update<typeof Role>) =>
      $.run(
        ChangeRole.make({ id: $.props.roleId, change: Change.Removed() }).pipe(
          Command.as(Message.Deleted()),
        ),
      ),
    Deleted: ($: Update<typeof Role>) =>
      $.run(Shared.BankNavigate.make({ href: Studio.studioPaths.bank }).pipe(Command.asNoop)),
    Saved: ($: Update<typeof Role>, { error }: typeof Message.cases.Saved.Type) =>
      error ? $.evolve({ error }) : $,
  },
  subscriptions: Role.subscriptions(({ props }) => [
    Subscription.make(
      'role-hydrated',
      Stream.map(Client.isHydrated, (hydrated) => Message.Hydrated({ hydrated })),
    ),
    Subscription.make('role-bank', props.roleId, (id) =>
      Stream.map(BankUi.bank, (tree) =>
        Message.Loaded({ tree, discarded: Blank.wasDiscarded(id) }),
      ),
    ),
    Subscription.make(
      'role-technologies',
      Stream.map(BankUi.technologies, (items) =>
        Message.TechnologiesLoaded({ technologies: items }),
      ),
    ),
    Shared.discardBlank('role', props.roleId),
  ]),
};

export const layers = Layer.mergeAll(
  ChangeRole.layer,
  Shared.bankPrivacyLayer,
  Shared.addBankRecordLayer,
  Shared.bankNavigateLayer,
);
