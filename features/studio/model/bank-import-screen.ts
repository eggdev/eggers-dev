import * as Studio from '@features/studio/gate';
import * as Shared from '@features/studio/model/bank-screen';
import * as ImportMemory from '@features/studio/model/import-memory';
import type { Update } from '@repo/application/ui/update';
import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as Import from '@repo/bank/contract/import';
import * as Plan from '@repo/bank/contract/import-plan';
import * as ImportRoute from '@repo/bank/contract/import-route';
import type * as Run from '@repo/bank/contract/import-run';
import * as Steps from '@repo/bank/contract/import-steps';
import * as BankUi from '@repo/bank/ui/bank';
import * as BankHttp from '@repo/bank/ui/http';
import * as ImportUi from '@repo/bank/ui/import';
import * as Client from '@repo/sync/ui/client';
import * as Http from '@repo/sync/ui/studio-http';
import { Effect, Layer, Option, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';
import { HtmlSubscription } from 'effect/ui/html';

const snapshot = Schema.Struct({
  tree: Shared.bankTree,
  credentials: Shared.credentialsSnapshot,
  roleId: Schema.String,
});
type Snapshot = typeof snapshot.Type;

function previewOf(block: Import.ImportBlock, { tree, credentials, roleId }: Snapshot) {
  const home = tree.roles.find(({ role }) => role.id === roleId)?.role;
  const target: Plan.ImportTarget = home ? { kind: 'role', role: home } : { kind: 'bank' };
  return Plan.previewImport(block, tree, target, credentials);
}

export function placeAfter(
  preview: Plan.ImportPreview,
  run: Pick<Run.ImportRun, 'steps' | 'failed'>,
) {
  const role = run.steps.find(({ key }) => key === Plan.roleKey);
  if (role) {
    return run.failed.has(Plan.roleKey) ? '' : role.id;
  }
  return preview.home?.id ?? '';
}

const Confirmation = UiSchema.TaggedEnum({
  PreviewChanged: { latest: snapshot },
  Imported: { href: Schema.String },
  ImportFailed: { problem: Schema.String },
});

export class AddImport extends Command.Service<AddImport>()('Studio/Bank/AddImport', {
  args: { text: Schema.String, checked: snapshot, ticks: Schema.Array(Schema.String) },
  success: Confirmation,
}) {
  static readonly layer = this.toLayer(
    Effect.map(Client.ClientSync, (pool) =>
      Effect.fn('Studio.Bank.import')(function* ({ text, checked, ticks }) {
        const read = Import.readImport(text);
        if (!read.ok) {
          return Confirmation.ImportFailed({ problem: read.problem });
        }
        const live = yield* Effect.provideService(
          Effect.all({
            tree: Stream.runHead(BankUi.bank),
            credentials: Stream.runHead(BankUi.credentials),
          }),
          Client.ClientSync,
          pool,
        );
        if (Option.isNone(live.tree) || Option.isNone(live.credentials)) {
          return Confirmation.ImportFailed({ problem: 'The bank could not be read. Try again.' });
        }
        const latest = {
          tree: live.tree.value,
          credentials: live.credentials.value,
          roleId: checked.roleId,
        };
        const preview = previewOf(read.block, latest);
        const targetGone =
          checked.tree.roles.some(({ role }) => role.id === checked.roleId) &&
          !latest.tree.roles.some(({ role }) => role.id === checked.roleId);
        if (targetGone || Plan.previewChanged(previewOf(read.block, checked), preview)) {
          return Confirmation.PreviewChanged({ latest });
        }
        const run = yield* Effect.provideService(
          ImportUi.addBankImport(preview, new Set(ticks)),
          Client.ClientSync,
          pool,
        );
        const place = placeAfter(preview, run);
        ImportMemory.noteImport({
          place,
          source: preview.source,
          run,
          again: checked.roleId
            ? Studio.studioPaths.importToRole(checked.roleId)
            : Studio.studioPaths.importWork,
        });
        return Confirmation.Imported({
          href: place ? Studio.studioPaths.role(place) : Studio.studioPaths.bank,
        });
      }),
    ),
  );
}

const Mined = UiSchema.TaggedEnum({
  Finished: { text: Schema.String, note: Schema.String, revision: Schema.Int },
  Failed: { problem: Schema.String },
});
type MineRepository = { readonly service: 'Studio/Bank/MineRepository' };
export const MineRepository = Command.Service<MineRepository>()('Studio/Bank/MineRepository', {
  args: { repo: Schema.String, author: Schema.String, revision: Schema.Int },
  success: Mined,
});
const miningLayer = MineRepository.toLayer(
  Effect.map(
    Http.StudioHttp,
    (http) =>
      ({ repo, author, revision }) =>
        BankHttp.mineGithubRepo({ repo, ...(author ? { author } : {}) }).pipe(
          Effect.provideService(Http.StudioHttp, http),
          Effect.match({
            onFailure: (error) => Mined.Failed({ problem: error.message }),
            onSuccess: (result) => {
              const { projectsFound, factsFound, filesScanned, treeTruncated } = result.summary;
              const files = treeTruncated
                ? `${filesScanned}+ files (partial tree)`
                : `${filesScanned} files`;
              const counts = [
                Shared.countLabel(projectsFound, 'project'),
                Shared.countLabel(factsFound, 'fact'),
              ].join(', ');
              return Mined.Finished({
                text: result.text,
                revision,
                note: `Mined ${result.repo}: ${counts} from ${files}.`,
              });
            },
          }),
        ),
  ),
);

const RememberDraft = Command.make(
  'Studio/Bank/RememberImportDraft',
  {
    args: { key: Schema.String, text: Schema.String },
  },
  ({ key, text }) =>
    Effect.as(
      Effect.sync(() => ImportMemory.keepDraft(key, text)),
      Component.noop,
    ),
);

const statsSchema = Schema.NullOr(Schema.declare(AgentStats.agentStatsRecord.is));
export const Message = UiSchema.TaggedEnum({
  Hydrated: { hydrated: Schema.Boolean },
  LoadedBank: { tree: Shared.bankTree },
  LoadedCredentials: { credentials: Shared.credentialsSnapshot },
  LoadedStats: { stats: statsSchema },
  LoadedDraft: { text: Schema.String },
  Typed: { text: Schema.String },
  Checked: {},
  Ticked: { key: Schema.String, on: Schema.Boolean },
  ClickedAdd: {},
  FinishedAdd: { result: Confirmation },
  TypedRepo: { repo: Schema.String },
  TypedAuthor: { author: Schema.String },
  ClickedMine: { repo: Schema.String, author: Schema.String },
  FinishedMine: { result: Mined },
});
const checkedSchema = Schema.NullOr(Schema.Struct({ text: Schema.String, snapshot }));
export const definition = {
  restore: false,
  name: 'BankImportScreen',
  props: Schema.Struct({ roleId: Schema.optionalKey(Schema.String), pulseVersion: Schema.Int }),
  model: Schema.Struct({
    hydrated: Schema.Boolean,
    tree: Schema.NullOr(Shared.bankTree),
    credentials: Schema.NullOr(Shared.credentialsSnapshot),
    stats: statsSchema,
    text: Schema.String,
    revision: Schema.Int,
    checked: checkedSchema,
    ticks: Schema.Array(Schema.String),
    problem: Schema.NullOr(Schema.String),
    changed: Schema.Boolean,
    repo: Schema.String,
    author: Schema.String,
    miningProblem: Schema.NullOr(Schema.String),
    miningNote: Schema.NullOr(Schema.String),
  }),
  message: Message,
} satisfies globalThis.Record<string, unknown> & { readonly restore: false };
const Screen = Component.define(definition);
type Model = typeof definition.model.Type;

export function currentPreview(model: Pick<Model, 'checked' | 'text'>) {
  if (!model.checked || model.checked.text !== model.text) {
    return null;
  }
  const read = Import.readImport(model.text);
  return read.ok ? previewOf(read.block, model.checked.snapshot) : null;
}

export function checkBlock(text: string, current: Snapshot) {
  const read = Import.readImport(text);
  return {
    checked: { text, snapshot: current },
    ticks: read.ok ? [...Plan.defaultTicks(previewOf(read.block, current))] : [],
    problem: read.ok ? null : read.problem,
  };
}

export const logic = {
  init: Screen.init(() => ({
    hydrated: false,
    tree: null,
    credentials: null,
    stats: null,
    text: '',
    revision: 0,
    checked: null,
    ticks: [],
    problem: null,
    changed: false,
    repo: '',
    author: '',
    miningProblem: null,
    miningNote: null,
  })),
  update: {
    Hydrated: ($: Update<typeof Screen>, { hydrated }: typeof Message.cases.Hydrated.Type) =>
      $.evolve({ hydrated }),
    LoadedBank: ($: Update<typeof Screen>, { tree }: typeof Message.cases.LoadedBank.Type) =>
      $.evolve({ tree }),
    LoadedCredentials: (
      $: Update<typeof Screen>,
      { credentials }: typeof Message.cases.LoadedCredentials.Type,
    ) => $.evolve({ credentials }),
    LoadedStats: ($: Update<typeof Screen>, { stats }: typeof Message.cases.LoadedStats.Type) =>
      $.evolve({ stats }),
    LoadedDraft: ($: Update<typeof Screen>, { text }: typeof Message.cases.LoadedDraft.Type) =>
      $.model.revision === 0 ? $.evolve({ text }) : $,
    Typed: ($: Update<typeof Screen>, { text }: typeof Message.cases.Typed.Type) =>
      $.evolve({ text, revision: $.model.revision + 1, problem: null, changed: false }).run(
        RememberDraft.make({ key: $.props.roleId ?? '', text }),
      ),
    Checked: ($: Update<typeof Screen>) => {
      const { tree, credentials, text } = $.model;
      return tree && credentials
        ? $.evolve({
            ...checkBlock(text, { tree, credentials, roleId: $.props.roleId ?? '' }),
            changed: false,
          })
        : $;
    },
    Ticked: ($: Update<typeof Screen>, { key, on }: typeof Message.cases.Ticked.Type) => {
      const preview = currentPreview($.model);
      return preview
        ? $.evolve({ ticks: [...Plan.setTick(preview, new Set($.model.ticks), key, on)] })
        : $;
    },
    ClickedAdd: ($: Update<typeof Screen>) => {
      const { text, checked, ticks } = $.model;
      const preview = currentPreview($.model);
      if (
        !checked ||
        !preview ||
        !Steps.countsLabel(Steps.importSteps(preview, new Set(ticks), ''))
      ) {
        return $;
      }
      return $.evolve({ problem: null }).run(
        AddImport.make({ text, checked: checked.snapshot, ticks }).pipe(
          Command.map((result) => Message.FinishedAdd({ result })),
        ),
      );
    },
    FinishedAdd: ($: Update<typeof Screen>, { result }: typeof Message.cases.FinishedAdd.Type) =>
      Confirmation.match(result, {
        PreviewChanged: ({ latest }) =>
          $.evolve({ ...checkBlock($.model.text, latest), changed: true }),
        Imported: ({ href }) => $.run(Shared.BankNavigate.make({ href }).pipe(Command.asNoop)),
        ImportFailed: ({ problem }) => $.evolve({ problem }),
      }),
    TypedRepo: ($: Update<typeof Screen>, { repo }: typeof Message.cases.TypedRepo.Type) =>
      $.evolve({ repo, miningProblem: null }),
    TypedAuthor: ($: Update<typeof Screen>, { author }: typeof Message.cases.TypedAuthor.Type) =>
      $.evolve({ author }),
    ClickedMine: (
      $: Update<typeof Screen>,
      { repo, author }: typeof Message.cases.ClickedMine.Type,
    ) => {
      if (!ImportRoute.parseGithubRepo(repo.trim())) {
        return $.evolve({
          miningProblem:
            'Enter a GitHub repository as owner/repo or https://github.com/owner/repo.',
        });
      }
      return $.evolve({ miningProblem: null, miningNote: null }).run(
        MineRepository.make({
          repo: repo.trim(),
          author: author.trim(),
          revision: $.model.revision,
        }).pipe(Command.map((result) => Message.FinishedMine({ result }))),
      );
    },
    FinishedMine: ($: Update<typeof Screen>, { result }: typeof Message.cases.FinishedMine.Type) =>
      Mined.match(result, {
        Failed: ({ problem }) => $.evolve({ miningProblem: problem }),
        Finished: ({ text, note, revision }) => {
          const { tree, credentials } = $.model;
          if ($.model.revision !== revision) {
            return $.evolve({
              miningNote: `${note} You edited the pasted data while it ran. Run Mine repository again to replace it.`,
            });
          }
          const key = $.props.roleId ?? '';
          const nextCheck =
            tree && credentials ? checkBlock(text, { tree, credentials, roleId: key }) : {};
          return $.evolve({
            ...nextCheck,
            text,
            miningNote: note,
            changed: false,
            revision: revision + 1,
          }).run(RememberDraft.make({ key, text }));
        },
      }),
  },
  subscriptions: Screen.subscriptions(({ props }) => [
    HtmlSubscription.shortcuts([
      { key: 'Enter', mod: true, whileTyping: true, message: Message.Checked() },
    ]),
    Subscription.make(
      'import-hydrated',
      Stream.map(Client.isHydrated, (hydrated) => Message.Hydrated({ hydrated })),
    ),
    Subscription.make(
      'import-bank',
      Stream.map(BankUi.bank, (tree) => Message.LoadedBank({ tree })),
    ),
    Subscription.make(
      'import-credentials',
      Stream.map(BankUi.credentials, (credentials) => Message.LoadedCredentials({ credentials })),
    ),
    Subscription.make(
      'import-stats',
      Stream.map(BankUi.agentStats, (stats) => Message.LoadedStats({ stats: stats ?? null })),
    ),
    Subscription.make('import-draft', props.roleId ?? '', (key) =>
      Stream.fromEffect(
        Effect.sync(() => Message.LoadedDraft({ text: ImportMemory.draftOf(key) })),
      ),
    ),
  ]),
};

export const layers = Layer.mergeAll(AddImport.layer, miningLayer, Shared.bankNavigateLayer);
