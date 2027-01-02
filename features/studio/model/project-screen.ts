import * as Studio from '@features/studio/gate';
import * as Shared from '@features/studio/model/bank-screen';
import * as Blank from '@features/studio/model/blank-records';
import * as Routes from '@repo/application/ui/routes';
import type { Update } from '@repo/application/ui/update';
import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as Bank from '@repo/bank/contract/bank';
import * as Suggestions from '@repo/bank/contract/suggestions';
import * as Technologies from '@repo/bank/contract/technologies';
import * as TechCommands from '@repo/bank/contract/technology-commands';
import * as Tree from '@repo/bank/contract/tree';
import * as BankUi from '@repo/bank/ui/bank';
import * as Client from '@repo/sync/ui/client';
import { Effect, Layer, Schema, Stream } from 'effect';
import { SecureRandom } from 'effect/crypto';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

export const projectField = Schema.Literals([
  'name',
  'roleId',
  'context',
  'action',
  'result',
  'learning',
  'teamSize',
  'partners',
  'reach',
]);
const Tab = Schema.Literals(['story', 'facts', 'technologies']);
const technologies = Schema.Array(Schema.declare(Bank.technologyRecord.is));
const suggestions = Schema.Array(Schema.declare(Suggestions.suggestionRecord.is));
const stats = Schema.NullOr(Schema.declare(AgentStats.agentStatsRecord.is));
const technologyAction = Schema.Literals(['confirm', 'dismiss', 'remove']);

export const Change = UiSchema.TaggedEnum({
  Edited: { field: projectField, value: Schema.String },
  ChangedActive: { active: Schema.Boolean },
  Deleted: {},
  AddedFact: {},
  EditedFact: { id: Schema.String, text: Schema.String, next: Schema.Boolean },
  DeletedFact: { id: Schema.String },
  AddedTechnology: { name: Schema.String },
  ChangedTechnology: { id: Schema.String, action: technologyAction },
  AskedWording: { part: Schema.Literals(Suggestions.suggestionParts), recordId: Schema.String },
  AcceptedWording: { id: Schema.String, text: Schema.String },
  DismissedWording: { id: Schema.String },
});

const technologyCommand = {
  confirm: TechCommands.confirmTechnology,
  dismiss: TechCommands.dismissTechnology,
  remove: TechCommands.removeTechnology,
};

const projectWrite = Effect.fn('Studio.Bank.writeProject')(function* (
  id: string,
  change: typeof Change.Type,
) {
  const at = yield* Shared.timestamp;
  const pool = yield* Client.ClientSync;
  const addFact = () =>
    BankUi.runBankCommand(Bank.addFact, {
      id: SecureRandom.uuidV4Unsafe(),
      projectId: id,
      at,
    });
  const write = Change.match(change, {
    Edited: ({ field, value }) =>
      BankUi.runBankCommand(Bank.editProject, { id, at, [field]: value.trim() }),
    ChangedActive: ({ active }) => BankUi.runBankCommand(Bank.editProject, { id, at, active }),
    Deleted: () => BankUi.runBankCommand(Bank.deleteProject, { id }),
    AddedFact: addFact,
    EditedFact: ({ id: factId, text, next }) =>
      Effect.gen(function* () {
        const transaction = yield* BankUi.runBankCommand(Bank.editFact, {
          id: factId,
          text: text.trim(),
          at,
        });
        if (next && text.trim() && pool.isPending(transaction)) {
          return yield* addFact();
        }
        return transaction;
      }),
    DeletedFact: ({ id: factId }) => BankUi.runBankCommand(Bank.deleteFact, { id: factId }),
    AddedTechnology: ({ name }) => {
      const item = Technologies.technologyOf(name);
      if (!item) {
        return Effect.succeed('');
      }
      return BankUi.runBankCommand(TechCommands.addTechnology, {
        projectId: id,
        at,
        key: item.key,
        name: item.name,
      });
    },
    ChangedTechnology: ({ id: technologyId, action }) =>
      BankUi.runBankCommand(technologyCommand[action], { id: technologyId, at }),
    AskedWording: ({ part, recordId }) =>
      BankUi.runBankCommand(Suggestions.suggestWording, { part, recordId, at }),
    AcceptedWording: ({ id: suggestionId, text }) =>
      BankUi.runBankCommand(Suggestions.acceptSuggestion, {
        id: suggestionId,
        text: text.trim(),
        at,
      }),
    DismissedWording: ({ id: suggestionId }) =>
      BankUi.runBankCommand(Suggestions.dismissSuggestion, { id: suggestionId }),
  });

  if (Change.is('Deleted')(change)) {
    yield* write;
    return null;
  }
  Blank.markTouched(id);
  return yield* Shared.acknowledged(write);
});

export class EditProject extends Command.Service<EditProject>()('Studio/Bank/EditProject', {
  args: { id: Schema.String, change: Change, group: Schema.String },
  group: ['group'],
  success: Schema.NullOr(Schema.String),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Client.ClientSync,
      (pool) =>
        ({ id, change }) =>
          Effect.provideService(projectWrite(id, change), Client.ClientSync, pool),
    ),
  );
}

export const Message = UiSchema.TaggedEnum({
  Hydrated: { hydrated: Schema.Boolean },
  Loaded: { tree: Shared.bankTree, discarded: Schema.Boolean, pending: Schema.Boolean },
  LoadedTechnologies: { technologies },
  LoadedSuggestions: { suggestions },
  LoadedStats: { stats },
  Changed: { change: Change },
  SelectedTab: { tab: Schema.String },
  ToggledAllFacts: {},
  ChangedPrivacy: {
    record: Schema.Literals(['project', 'fact']),
    id: Schema.String,
    value: Schema.Boolean,
  },
  TypedTechnology: { value: Schema.String },
  EditedSuggestion: { id: Schema.String, value: Schema.String },
  FieldDirty: { id: Schema.String, dirty: Schema.Boolean },
  Deleted: { href: Schema.String },
  Saved: { error: Schema.NullOr(Schema.String) },
});

export const definition = {
  name: 'ProjectScreen',
  props: Schema.Struct({
    projectId: Schema.String,
    pulseVersion: Schema.Int,
    tab: Schema.optionalKey(Schema.String),
  }),
  model: Schema.Struct({
    hydrated: Schema.Boolean,
    tree: Schema.NullOr(Shared.bankTree),
    discarded: Schema.Boolean,
    technologies,
    suggestions,
    stats,
    showAllFacts: Schema.Boolean,
    technology: Schema.String,
    suggestionText: Schema.Record(Schema.String, Schema.String),
    dirtyFields: Schema.Array(Schema.String),
    error: Schema.NullOr(Schema.String),
    edited: Schema.Boolean,
  }),
  message: Message,
};
const Screen = Component.define(definition);
const isTab = Schema.is(Tab);

export function tabOf(tab?: string): typeof Tab.Type {
  return tab && isTab(tab) ? tab : 'facts';
}

const updateDirtyFields = (fields: ReadonlyArray<string>, id: string, dirty: boolean) => {
  if (!dirty) {
    return fields.filter((item) => item !== id);
  }
  return fields.includes(id) ? fields : [...fields, id];
};

// A server creation time can briefly sort an earlier fact after a pending one.
// Keep the open editor's rows in place, using only data from the new snapshot.
function keepFactOrder(previous: Tree.BankTree, tree: Tree.BankTree, projectId: string) {
  const prior = Tree.projectsIn(previous).find(({ project }) => project.id === projectId);
  if (!prior?.facts.length) {
    return tree;
  }
  const ranks = new Map(prior.facts.map(({ id }, index) => [id, index]));
  const rank = (fact: Bank.Fact) => ranks.get(fact.id) ?? ranks.size;
  const order = (node: Tree.ProjectNode) =>
    node.project.id === projectId
      ? { ...node, facts: node.facts.toSorted((a, b) => rank(a) - rank(b)) }
      : node;
  return {
    roles: tree.roles.map((role) => ({ ...role, projects: role.projects.map(order) })),
    outside: tree.outside.map(order),
  };
}

export const logic = {
  init: Screen.init(() => ({
    hydrated: false,
    tree: null,
    discarded: false,
    technologies: [],
    suggestions: [],
    stats: null,
    showAllFacts: false,
    technology: '',
    suggestionText: {},
    dirtyFields: [],
    error: null,
    edited: false,
  })),
  update: {
    Hydrated: ($: Update<typeof Screen>, { hydrated }: typeof Message.cases.Hydrated.Type) =>
      $.evolve({ hydrated }),
    Loaded: (
      $: Update<typeof Screen>,
      { tree, discarded, pending }: typeof Message.cases.Loaded.Type,
    ) => {
      const editing = pending || $.model.dirtyFields.length > 0;
      return $.evolve({
        tree: editing && $.model.tree ? keepFactOrder($.model.tree, tree, $.props.projectId) : tree,
        discarded,
      });
    },
    LoadedTechnologies: (
      $: Update<typeof Screen>,
      { technologies: items }: typeof Message.cases.LoadedTechnologies.Type,
    ) => $.evolve({ technologies: items }),
    LoadedSuggestions: (
      $: Update<typeof Screen>,
      { suggestions: items }: typeof Message.cases.LoadedSuggestions.Type,
    ) => $.evolve({ suggestions: items }),
    LoadedStats: (
      $: Update<typeof Screen>,
      { stats: value }: typeof Message.cases.LoadedStats.Type,
    ) => $.evolve({ stats: value }),
    SelectedTab: ($: Update<typeof Screen>, { tab }: typeof Message.cases.SelectedTab.Type) =>
      isTab(tab)
        ? $.run(
            Shared.BankNavigate.make({
              href: Routes.WebRoute.BankProject.href({
                params: { id: $.props.projectId },
                search: { tab },
              }),
              replace: true,
            }).pipe(Command.asNoop),
          )
        : $,
    ToggledAllFacts: ($: Update<typeof Screen>) => $.evolve({ showAllFacts: (open) => !open }),
    TypedTechnology: (
      $: Update<typeof Screen>,
      { value }: typeof Message.cases.TypedTechnology.Type,
    ) => $.evolve({ technology: value }),
    EditedSuggestion: (
      $: Update<typeof Screen>,
      { id, value }: typeof Message.cases.EditedSuggestion.Type,
    ) => $.evolve({ suggestionText: { ...$.model.suggestionText, [id]: value } }),
    FieldDirty: ($: Update<typeof Screen>, { id, dirty }: typeof Message.cases.FieldDirty.Type) =>
      $.evolve({ dirtyFields: (fields) => updateDirtyFields(fields, id, dirty) }),
    Changed: ($: Update<typeof Screen>, { change }: typeof Message.cases.Changed.Type) => {
      const id = $.props.projectId;
      if (Change.is('Deleted')(change)) {
        const parent = $.model.tree?.roles.find(({ projects }) =>
          projects.some(({ project }) => project.id === id),
        );
        const href = parent ? Studio.studioPaths.role(parent.role.id) : Studio.studioPaths.bank;
        return $.run(
          EditProject.make({ id, change, group: 'delete' }).pipe(
            Command.as(Message.Deleted({ href })),
          ),
        );
      }
      if (Change.is('AddedTechnology')(change) && !Technologies.technologyOf(change.name)) {
        return $.evolve({ error: 'Enter a technology name.' });
      }
      let clearedField: string | null = null;
      let group: string = change._tag;
      if (Change.is('AskedWording')(change)) {
        group = `suggest-${change.part}-${change.recordId}`;
      } else if (Change.is('Edited')(change)) {
        clearedField = `project-${change.field}`;
        group = `field-${change.field}`;
      } else if (Change.is('EditedFact')(change)) {
        clearedField = `fact-${change.id}`;
        group = `fact-${change.id}`;
      } else if (Change.is('DeletedFact')(change)) {
        clearedField = `fact-${change.id}`;
        group = `fact-${change.id}`;
      }
      return $.evolve({
        edited: true,
        error: null,
        dirtyFields:
          clearedField === null
            ? $.model.dirtyFields
            : $.model.dirtyFields.filter((item) => item !== clearedField),
        showAllFacts: Change.is('AddedFact')(change) ? true : $.model.showAllFacts,
        technology: Change.is('AddedTechnology')(change) ? '' : $.model.technology,
      }).run(
        EditProject.make({ id, change, group }).pipe(
          Command.map((error) => Message.Saved({ error })),
        ),
      );
    },
    ChangedPrivacy: (
      $: Update<typeof Screen>,
      { record, id, value }: typeof Message.cases.ChangedPrivacy.Type,
    ) =>
      $.evolve({ edited: true, error: null }).run(
        Shared.BankPrivacy.make({ record, id, private: value }).pipe(
          Command.map((error) => Message.Saved({ error })),
        ),
      ),
    Deleted: ($: Update<typeof Screen>, { href }: typeof Message.cases.Deleted.Type) =>
      $.run(Shared.BankNavigate.make({ href }).pipe(Command.asNoop)),
    Saved: ($: Update<typeof Screen>, { error }: typeof Message.cases.Saved.Type) =>
      error ? $.evolve({ error }) : $,
  },
  subscriptions: Screen.subscriptions(({ props }) => [
    Subscription.make(
      'project-hydrated',
      Stream.map(Client.isHydrated, (hydrated) => Message.Hydrated({ hydrated })),
    ),
    Subscription.make('project-bank', props.projectId, (id) =>
      Stream.unwrap(
        Effect.map(Client.ClientSync, (pool) =>
          Stream.map(BankUi.bank, (tree) =>
            Message.Loaded({
              tree,
              discarded: Blank.wasDiscarded(id),
              pending: pool.pendingCount() > 0,
            }),
          ),
        ),
      ),
    ),
    Subscription.make(
      'project-technologies',
      Stream.map(BankUi.technologies, (items) =>
        Message.LoadedTechnologies({ technologies: items }),
      ),
    ),
    Subscription.make(
      'project-suggestions',
      Stream.map(BankUi.suggestions, (items) =>
        Message.LoadedSuggestions({ suggestions: [...items.values()] }),
      ),
    ),
    Subscription.make(
      'project-agent-stats',
      Stream.map(BankUi.agentStats, (value) => Message.LoadedStats({ stats: value ?? null })),
    ),
    Shared.discardBlank('project', props.projectId),
  ]),
};
export const layers = Layer.mergeAll(
  EditProject.layer,
  Shared.bankPrivacyLayer,
  Shared.bankNavigateLayer,
);
