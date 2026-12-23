import * as Studio from '@features/studio/gate';
import * as BankFields from '@features/studio/model/bank-fields';
import * as Blank from '@features/studio/model/blank-records';
import * as ImportMemory from '@features/studio/model/import-memory';
import * as Routes from '@repo/application/ui/routes';
import type { Update } from '@repo/application/ui/update';
import * as Bank from '@repo/bank/contract/bank';
import * as Credentials from '@repo/bank/contract/credentials';
import * as ImportRun from '@repo/bank/contract/import-run';
import * as ImportSteps from '@repo/bank/contract/import-steps';
import * as BankUi from '@repo/bank/ui/bank';
import * as ImportUi from '@repo/bank/ui/import';
import * as Client from '@repo/sync/ui/client';
import { Clock, Effect, Layer, Option, Schema, Stream } from 'effect';
import { SecureRandom } from 'effect/crypto';
import { Command, Component, Router, Subscription, UiSchema } from 'effect/ui';

export const countLabel = (count: number, noun: string) =>
  count === 1 ? `1 ${noun}` : `${count} ${noun}s`;

const roleSchema = Schema.declare(Bank.roleRecord.is);
const projectSchema = Schema.declare(Bank.projectRecord.is);
const projectNode = Schema.Struct({
  project: projectSchema,
  facts: Schema.Array(Schema.declare(Bank.factRecord.is)),
});
export const bankTree = Schema.Struct({
  roles: Schema.Array(Schema.Struct({ role: roleSchema, projects: Schema.Array(projectNode) })),
  outside: Schema.Array(projectNode),
});
export const credentialsSnapshot = Schema.Struct({
  education: Schema.Array(Schema.declare(Credentials.educationRecord.is)),
  certifications: Schema.Array(Schema.declare(Credentials.certificationRecord.is)),
});

export const timestamp = Effect.map(Clock.currentTimeMillis, (now) => new Date(now).toISOString());

/** The pool may show local edits before it receives the server's answer. */
export const acknowledged = Effect.fn('Studio.Bank.acknowledged')(function* (
  write: Effect.Effect<string, never, Client.ClientSync>,
) {
  const pool = yield* Client.ClientSync;
  const transactionId = yield* write;
  function rejection() {
    const last = pool.lastRejection();
    return last?.transactionId === transactionId ? last.reason : null;
  }
  let reason = rejection();
  const result = yield* Client.watchSnapshot(
    () => ({ pending: pool.isPending(transactionId), reason }),
    (changed) => {
      const stopPending = pool.onPending(changed);
      const stopRejection = pool.watchRejection(() => {
        reason = rejection() ?? reason;
        changed();
      });
      return () => {
        stopPending();
        stopRejection();
      };
    },
  ).pipe(
    Stream.filter((state) => !state.pending),
    Stream.runHead,
  );
  return Option.isSome(result) ? result.value.reason : null;
});

type BankNavigate = { readonly service: 'Studio/Bank/Navigate' };
export const BankNavigate = Command.Service<BankNavigate>()('Studio/Bank/Navigate', {
  args: { href: Schema.String, replace: Schema.optionalKey(Schema.Boolean) },
  success: Router.Outcome,
});
export const bankNavigateLayer = BankNavigate.toLayer(
  Effect.map(
    Router.Router,
    (router) =>
      ({ href, replace }) =>
        router.navigate(href, replace ? { replace: true } : undefined),
  ),
);

type AddBankRecord = { readonly service: 'Studio/Bank/AddRecord' };
export const AddBankRecord = Command.Service<AddBankRecord>()('Studio/Bank/AddRecord', {
  args: {
    kind: Schema.Literals(['job', 'side', 'project']),
    roleId: Schema.String,
  },
  success: Schema.NullOr(Schema.String),
});
export const addBankRecordLayer = AddBankRecord.toLayer(
  Effect.map(Client.ClientSync, (pool) =>
    Effect.fn('Studio.Bank.addRecord')(function* ({ kind, roleId }) {
      const id = SecureRandom.uuidV4Unsafe();
      const at = yield* timestamp;
      const transactionId =
        kind === 'project'
          ? pool.run(Bank.addProject, { id, roleId, at })
          : pool.run(Bank.addRole, { id, kind, at });
      if (!pool.isPending(transactionId)) {
        return null;
      }
      Blank.markAdded(id);
      if (kind === 'project' && roleId) {
        Blank.markTouched(roleId);
      }
      return kind === 'project' ? Studio.studioPaths.project(id) : Studio.studioPaths.role(id);
    }),
  ),
);

type BankPrivacy = { readonly service: 'Studio/Bank/Privacy' };
export const BankPrivacy = Command.Service<BankPrivacy>()('Studio/Bank/Privacy', {
  args: {
    record: Schema.Literals(Bank.bankKinds),
    id: Schema.String,
    private: Schema.Boolean,
  },
  group: ['id'],
  success: Schema.NullOr(Schema.String),
});
export const bankPrivacyLayer = BankPrivacy.toLayer(
  Effect.map(Client.ClientSync, (pool) =>
    Effect.fn('Studio.Bank.markPrivate')(function* (change) {
      const at = yield* timestamp;
      Blank.markTouched(change.id);
      return yield* acknowledged(BankUi.runBankCommand(Bank.markPrivate, { ...change, at })).pipe(
        Effect.provideService(Client.ClientSync, pool),
      );
    }),
  ),
);

export function discardBlank(kind: 'role' | 'project', id: string) {
  return Subscription.make('bank-blank', [kind, id], ([record, key]) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const pool = yield* Client.ClientSync;
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (!Blank.isUntouched(key)) {
              return;
            }
            if (record === 'role') {
              const role = pool.get(Bank.roleRecord, key);
              const projects = pool.ids(Bank.projectRecord, undefined, {
                field: 'roleId',
                equals: key,
              });
              if (role && Blank.isBlankRole(role, projects.length)) {
                Blank.markDiscarded(key);
                pool.run(Bank.deleteRole, { id: key });
              }
              return;
            }
            const project = pool.get(Bank.projectRecord, key);
            const where = { field: 'projectId', equals: key } satisfies {
              field: 'projectId';
              equals: string;
            };
            const facts = pool.ids(Bank.factRecord, undefined, where);
            const technologies = pool.ids(Bank.technologyRecord, undefined, where);
            if (project && Blank.isBlankProject(project, facts.length, technologies.length)) {
              Blank.markDiscarded(key);
              pool.run(Bank.deleteProject, { id: key });
            }
          }),
        );
        return Stream.never;
      }),
    ),
  );
}

export const {
  FieldMessage,
  fieldDefinition,
  fieldLogic,
  MonthMessage,
  monthDefinition,
  monthLogic,
  shownMonth,
} = BankFields;

function heldOf(pool: Client.SyncClient): ImportRun.HeldOf {
  return (step) => {
    const { id } = step;
    const held = {
      role: () => pool.get(Bank.roleRecord, id),
      project: () => pool.get(Bank.projectRecord, id),
      fact: () => pool.get(Bank.factRecord, id),
      education: () => pool.get(Credentials.educationRecord, id),
      certification: () => pool.get(Credentials.certificationRecord, id),
      technology: () => pool.get(Bank.technologyRecord, id),
    };
    return held[step.kind]();
  };
}

const itemNames: globalThis.Record<ImportSteps.ImportKind, string> = {
  role: 'Role',
  project: 'Project',
  fact: 'Fact',
  technology: 'Technology',
  education: 'School',
  certification: 'Certification',
};

function importReportOf(pool: Client.SyncClient, place: string, fallback: boolean) {
  const latest = ImportMemory.lastImport();
  if (
    !latest ||
    (latest.place !== place && (!fallback || pool.get(Bank.roleRecord, latest.place)))
  ) {
    return null;
  }
  const pending = new Set([...latest.run.sent.values()].flat().filter(pool.isPending));
  const states = ImportRun.stepStates(latest.run, heldOf(pool), pending);
  const { steps } = latest.run;
  const missing = steps.filter((step) => states.get(step.key) === 'missing');
  return {
    source: latest.source.trim(),
    again: latest.again,
    added: ImportSteps.countsLabel(steps.filter((step) => states.get(step.key) === 'added')),
    sending: ImportSteps.countsLabel(steps.filter((step) => states.get(step.key) === 'sending')),
    missing: ImportSteps.countsLabel(missing),
    items: missing.map((step) => ({
      key: step.key,
      label: `${itemNames[step.kind]}: ${step.label}`,
    })),
  };
}

const report = Schema.NullOr(
  Schema.Struct({
    source: Schema.String,
    again: Schema.String,
    added: Schema.String,
    sending: Schema.String,
    missing: Schema.String,
    items: Schema.Array(Schema.Struct({ key: Schema.String, label: Schema.String })),
  }),
);
export const ReportMessage = UiSchema.TaggedEnum({
  Received: { report },
  Retried: {},
  Closed: {},
});
type RetryImport = { readonly service: 'Studio/Bank/RetryImport' };
export const RetryImport = Command.Service<RetryImport>()('Studio/Bank/RetryImport');
export const retryImportLayer = RetryImport.toLayer(
  Effect.map(
    Client.ClientSync,
    (pool) => () =>
      Effect.gen(function* () {
        const shown = ImportMemory.lastImport();
        if (shown) {
          const run = yield* ImportUi.retryBankImport(shown.run, heldOf(pool)).pipe(
            Effect.provideService(Client.ClientSync, pool),
          );
          ImportMemory.noteImport({ ...shown, run });
        }
        return Component.noop;
      }),
  ),
);
const CloseReport = Command.make('Studio/Bank/CloseReport', {}, () =>
  Effect.as(Effect.sync(ImportMemory.clearImportReport), Component.noop),
);
export const reportDefinition = {
  restore: false,
  name: 'BankImportReport',
  props: Schema.Struct({ place: Schema.String, fallback: Schema.Boolean }),
  model: report,
  message: ReportMessage,
} satisfies globalThis.Record<string, unknown> & { readonly restore: false };
const reportDef = Component.define(reportDefinition);
export const reportLogic = {
  init: reportDef.init(() => null),
  update: {
    Received: (_$: Update<typeof reportDef>, message: typeof ReportMessage.cases.Received.Type) =>
      message.report,
    Retried: ($: Update<typeof reportDef>) => $.run(RetryImport.make()),
    Closed: ($: Update<typeof reportDef>) => $.run(CloseReport.make()),
  },
  subscriptions: reportDef.subscriptions(({ props }) => [
    Subscription.make('bank-import-report', [props.place, props.fallback], ([place, fallback]) =>
      Stream.unwrap(
        Effect.map(Client.ClientSync, (pool) =>
          Client.watchSnapshot(
            () => ReportMessage.Received({ report: importReportOf(pool, place, fallback) }),
            (changed) => {
              const stop = [
                pool.onChange(changed),
                pool.onPending(changed),
                ImportMemory.watchLastImport(changed),
              ];
              return () => {
                for (const close of stop) {
                  close();
                }
              };
            },
          ),
        ),
      ),
    ),
  ]),
};
export const Message = UiSchema.TaggedEnum({
  Hydrated: { hydrated: Schema.Boolean },
  LoadedBank: { tree: bankTree },
  LoadedCredentials: { credentials: credentialsSnapshot },
  TypedSearch: { query: Schema.String },
  ClickedAdd: { kind: Schema.Literals(['job', 'side', 'project']) },
  Added: { href: Schema.NullOr(Schema.String) },
});

export const definition = {
  name: 'BankScreen',
  props: Schema.Struct({
    pulseVersion: Schema.Int,
    q: Schema.optionalKey(Schema.String),
  }),
  model: Schema.Struct({
    hydrated: Schema.Boolean,
    tree: Schema.NullOr(bankTree),
    credentials: credentialsSnapshot,
    failed: Schema.Boolean,
  }),
  message: Message,
};
const screenDef = Component.define(definition);
export const logic = {
  init: screenDef.init(() => ({
    hydrated: false,
    tree: null,
    credentials: { education: [], certifications: [] },
    failed: false,
  })),
  update: {
    Hydrated: ($: Update<typeof screenDef>, { hydrated }: typeof Message.cases.Hydrated.Type) =>
      $.evolve({ hydrated }),
    LoadedBank: ($: Update<typeof screenDef>, { tree }: typeof Message.cases.LoadedBank.Type) =>
      $.evolve({ tree }),
    LoadedCredentials: (
      $: Update<typeof screenDef>,
      { credentials }: typeof Message.cases.LoadedCredentials.Type,
    ) => $.evolve({ credentials }),
    TypedSearch: (
      $: Update<typeof screenDef>,
      { query }: typeof Message.cases.TypedSearch.Type,
    ) => {
      const href = Routes.WebRoute.Bank.href({ search: query.trim() ? { q: query } : {} });
      return $.run(BankNavigate.make({ href, replace: true }).pipe(Command.asNoop));
    },
    ClickedAdd: ($: Update<typeof screenDef>, { kind }: typeof Message.cases.ClickedAdd.Type) =>
      $.evolve({ failed: false }).run(
        AddBankRecord.make({ kind, roleId: '' }).pipe(
          Command.map((href) => Message.Added({ href })),
        ),
      ),
    Added: ($: Update<typeof screenDef>, { href }: typeof Message.cases.Added.Type) =>
      href ? $.run(BankNavigate.make({ href }).pipe(Command.asNoop)) : $.evolve({ failed: true }),
  },
  subscriptions: screenDef.subscriptions(() => [
    Subscription.make(
      'bank-hydrated',
      Stream.map(Client.isHydrated, (hydrated) => Message.Hydrated({ hydrated })),
    ),
    Subscription.make(
      'bank-tree',
      Stream.map(BankUi.bank, (tree) => Message.LoadedBank({ tree })),
    ),
    Subscription.make(
      'bank-credentials',
      Stream.map(BankUi.credentials, (credentials) => Message.LoadedCredentials({ credentials })),
    ),
  ]),
};
export const layers = Layer.mergeAll(addBankRecordLayer, bankNavigateLayer);
