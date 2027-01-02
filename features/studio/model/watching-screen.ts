import * as Work from '@features/studio/model/jobs-screen';
import type { Update } from '@repo/application/ui/update';
import * as Applications from '@repo/jobs/contract/applications';
import * as Openings from '@repo/jobs/contract/board-openings';
import * as Boards from '@repo/jobs/contract/boards';
import * as Career from '@repo/jobs/contract/career-direction';
import * as Stops from '@repo/jobs/contract/hard-stops';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as Sources from '@repo/jobs/contract/sources';
import * as JobsClient from '@repo/jobs/ui/client';
import * as Client from '@repo/sync/ui/client';
import { Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

const list = Schema.Array(Schema.String);
const preferenceFields = {
  titleWords: list,
  excludedWords: list,
  places: list,
  leftOut: list,
  authorizedIn: list,
  remote: Schema.Boolean,
  needsSponsorship: Schema.Boolean,
  payFloor: Schema.Int,
  payCurrency: Schema.Literals(Stops.payCurrencies),
  workplaces: Schema.Array(Schema.Literals(Applications.workplaces)),
  targetProblems: Schema.String,
  careerDirection: Schema.String,
  workPace: Schema.String,
  targetStages: Schema.Array(Schema.Literals(Career.companyStages)),
  priorities: Schema.Array(Schema.Literals(Career.careerPriorities)),
};
const company = Schema.declare(Jobs.watchedCompanyRecord.is);
const pull = Schema.declare(Openings.pullRecord.is);
const source = Schema.declare(Sources.sourceRecord.is);
const sourceId = Schema.Literals(Sources.sourceIds);
const field = Schema.Literals([
  'titleWords',
  'excludedWords',
  'places',
  'leftOut',
  'authorizedIn',
  'payFloor',
  'targetProblems',
  'careerDirection',
  'workPace',
]);
const draft = Schema.Record(field, Schema.String);
const full = Schema.Struct(preferenceFields);
const options = Schema.Struct({
  remote: Schema.optionalKey(preferenceFields.remote),
  needsSponsorship: Schema.optionalKey(preferenceFields.needsSponsorship),
  payCurrency: Schema.optionalKey(preferenceFields.payCurrency),
  workplaces: Schema.optionalKey(preferenceFields.workplaces),
  targetStages: Schema.optionalKey(preferenceFields.targetStages),
  priorities: Schema.optionalKey(preferenceFields.priorities),
});
export type TextField = typeof field.Type;
type PreferencePatch = Partial<typeof full.Type>;

export function preferenceChange(name: TextField, raw: string): PreferencePatch {
  if (name === 'payFloor') {
    const value = Number(raw);
    return {
      payFloor: Number.isInteger(value)
        ? Math.min(Stops.hardStopLimits.payFloor, Math.max(0, value))
        : 0,
    };
  }
  if (name === 'targetProblems' || name === 'careerDirection' || name === 'workPace') {
    return { [name]: raw.trim() };
  }
  const limit = name === 'authorizedIn' ? Stops.hardStopLimits.countries : Jobs.jobsLimits.words;
  return { [name]: Preferences.cleanList(raw.split(/[,\n]/u)).slice(0, limit) };
}

export function preferenceText(name: TextField, state: typeof full.Type) {
  const value = state[name];
  if (typeof value === 'number') {
    return value ? String(value) : '';
  }
  return typeof value === 'string' ? value : value.join(', ');
}

export const actions = UiSchema.TaggedEnum({
  Add: { name: Schema.String, boardUrl: Schema.String },
  Remove: { id: Schema.String },
  Source: { id: sourceId, enabled: Schema.Boolean },
  Preferences: {},
  Pull: {},
});
const preferenceEdit = Schema.Struct({
  field: Schema.optionalKey(field),
  raw: Schema.optionalKey(Schema.String),
  value: Schema.optionalKey(options),
});
export class SaveWatching extends Command.Service<SaveWatching>()('StudioJobs/SaveWatching', {
  args: { request: actions, edit: Schema.optionalKey(preferenceEdit) },
  success: Schema.String,
  mode: 'queue',
}) {
  static readonly layer = this.toLayer(
    Work.withSyncClient(({ request, edit }) =>
      actions.match(request, {
        Add: (data) =>
          Work.runStudioCommand(Jobs.addCompany, { name: data.name, boardUrl: data.boardUrl }),
        Remove: ({ id }) => Work.runStudioCommand(Jobs.removeCompany, { id }),
        Source: ({ id, enabled }) => Work.runStudioCommand(Sources.setSource, { id, enabled }),
        Preferences: () =>
          Work.runStudioCommand(
            Jobs.editPreferences,
            edit?.field ? preferenceChange(edit.field, edit.raw ?? '') : (edit?.value ?? {}),
          ),
        Pull: () => Work.runStudioCommand(Openings.pullNow, {}),
      }),
    ),
  );
}

const statusSection = Schema.Literals([
  'watch',
  'pull',
  'sources',
  'preferences',
  'career',
  'stops',
]);
const sectionStatus = Schema.Record(statusSection, Schema.String);
const saveProblem = Schema.Struct({
  section: statusSection,
  target: Schema.String,
  text: Schema.String,
});
const noStatus: typeof sectionStatus.Type = {
  watch: '',
  pull: '',
  sources: '',
  preferences: '',
  career: '',
  stops: '',
};

function preferenceSection(
  edit: typeof preferenceEdit.Type | undefined,
): typeof statusSection.Type {
  const { field: key, value } = edit ?? {};
  if (
    key === 'targetProblems' ||
    key === 'careerDirection' ||
    key === 'workPace' ||
    value?.targetStages ||
    value?.priorities
  ) {
    return 'career';
  }
  if (
    key === 'authorizedIn' ||
    key === 'payFloor' ||
    value?.needsSponsorship !== undefined ||
    value?.payCurrency ||
    value?.workplaces
  ) {
    return 'stops';
  }
  return 'preferences';
}

export const Message = UiSchema.TaggedEnum({
  CompaniesRead: { companies: Schema.Array(company), hydrated: Schema.Boolean },
  PreferencesRead: { preferences: full },
  SourcesRead: { sources: Schema.Array(source) },
  PullRead: { pull: Schema.NullOr(pull) },
  CompanyTyped: { field: Schema.Literals(['name', 'link']), value: Schema.String },
  WatchAdded: {},
  WatchRemoved: { id: Schema.String },
  SourceChanged: { id: sourceId, enabled: Schema.Boolean },
  PreferenceTyped: { field, raw: Schema.String },
  PreferenceCommitted: { field, raw: Schema.String },
  OptionsChanged: { value: options },
  PullRequested: {},
  Saved: {
    problem: Schema.String,
    operation: Schema.String,
    target: Schema.String,
    section: statusSection,
    edit: Schema.optionalKey(preferenceEdit),
  },
});
const model = Schema.Struct({
  companies: Schema.Array(company),
  hydrated: Schema.Boolean,
  preferences: full,
  drafts: draft,
  sources: Schema.Array(source),
  pull: Schema.NullOr(pull),
  name: Schema.String,
  link: Schema.String,
  status: sectionStatus,
  pendingSaves: Schema.Array(statusSection),
  saveProblems: Schema.Array(saveProblem),
  adding: Schema.Boolean,
  pulling: Schema.Boolean,
});

export const definition = {
  name: 'WatchingScreen',
  props: Schema.Struct({ pulseVersion: Schema.Int }),
  model,
  message: Message,
};
const component = Component.define(definition);
export const layers = SaveWatching.layer;

function saveFeedback(
  pendingSaves: typeof model.Type.pendingSaves,
  problems: typeof model.Type.saveProblems,
  result?: typeof saveProblem.Type,
) {
  // A retry replaces only its own failure, even when two fields share a section.
  const saveProblems = problems.filter(({ target }) => target !== result?.target);
  if (result?.text) {
    saveProblems.push(result);
  }
  const status = { ...noStatus };
  for (const { section, text } of saveProblems) {
    status[section] = text;
  }
  const latest = pendingSaves.at(-1);
  if (latest) {
    status[latest] = 'Saving…';
  } else if (result && saveProblems.length === 0) {
    status[result.section] = result.section === 'pull' ? 'Job pull requested' : 'All changes saved';
  }
  return { pendingSaves, saveProblems: latest ? saveProblems : [], status };
}

function watchProblem($: Update<typeof component>, text: string) {
  return $.evolve(
    saveFeedback($.model.pendingSaves, $.model.saveProblems, {
      section: 'watch',
      target: 'Add',
      text,
    }),
  );
}

function save(
  $: Update<typeof component>,
  request: typeof actions.Type,
  edit?: typeof preferenceEdit.Type,
  changes?: Partial<typeof model.Type>,
) {
  const [section, target] = actions.match(request, {
    Add: () => ['watch', 'Add'] as const,
    Remove: ({ id }) => ['watch', `Remove:${id}`] as const,
    Source: ({ id }) => ['sources', `Source:${id}`] as const,
    Preferences: () =>
      [
        preferenceSection(edit),
        edit?.field ??
          Object.keys(edit?.value ?? {})
            .toSorted()
            .join(','),
      ] as const,
    Pull: () => ['pull', 'Pull'] as const,
  });
  return $.evolve({
    ...changes,
    ...saveFeedback([...$.model.pendingSaves, section], $.model.saveProblems),
  }).run(
    SaveWatching.make({ request, ...(edit && { edit }) }).pipe(
      Command.map((problem) =>
        Message.Saved({ problem, operation: request._tag, section, target, ...(edit && { edit }) }),
      ),
    ),
  );
}

export const watchedCompaniesState = Client.isHydrated.pipe(
  Stream.switchMap((hydrated) =>
    hydrated
      ? JobsClient.watchedCompanies.pipe(
          Stream.map((companies) => Message.CompaniesRead({ companies, hydrated })),
        )
      : Stream.succeed(Message.CompaniesRead({ companies: [], hydrated })),
  ),
);

export const logic = {
  init: component.init((): typeof model.Type => ({
    companies: [],
    hydrated: false,
    preferences: Preferences.noPreferences,
    sources: [],
    pull: null,
    drafts: {
      titleWords: '',
      excludedWords: '',
      places: '',
      leftOut: '',
      authorizedIn: '',
      payFloor: '',
      targetProblems: '',
      careerDirection: '',
      workPace: '',
    },
    name: '',
    link: '',
    status: noStatus,
    pendingSaves: [],
    saveProblems: [],
    adding: false,
    pulling: false,
  })),
  update: {
    CompaniesRead: (
      $: Update<typeof component>,
      { companies, hydrated }: typeof Message.cases.CompaniesRead.Type,
    ) => $.evolve({ companies, hydrated }),
    SourcesRead: (
      $: Update<typeof component>,
      { sources }: typeof Message.cases.SourcesRead.Type,
    ) => $.evolve({ sources }),
    PullRead: (
      $: Update<typeof component>,
      { pull: current }: typeof Message.cases.PullRead.Type,
    ) => $.evolve({ pull: current }),
    PreferencesRead: (
      $: Update<typeof component>,
      { preferences }: typeof Message.cases.PreferencesRead.Type,
    ) => {
      const drafts = { ...$.model.drafts };
      for (const key of field.literals) {
        if (drafts[key] === preferenceText(key, $.model.preferences)) {
          drafts[key] = preferenceText(key, preferences);
        }
      }
      return $.evolve({ preferences, drafts });
    },
    CompanyTyped: ($: Update<typeof component>, change: typeof Message.cases.CompanyTyped.Type) =>
      $.evolve({ [change.field]: change.value }),
    WatchAdded: ($: Update<typeof component>) => {
      if ($.model.adding) {
        return $;
      }
      const problem = Boards.boardLinkProblem($.model.link);
      const board = Boards.boardOf($.model.link);
      if (problem || !board) {
        return watchProblem($, problem || 'Paste the link to the job board.');
      }
      const boardUrl = Boards.boardUrlOf(board);
      const duplicate = $.model.companies.some((item) => item.boardUrl === boardUrl);
      if (duplicate) {
        return watchProblem($, 'You already watch this company.');
      }
      const name = $.model.name.trim() || board.name;
      return save($, actions.Add({ name, boardUrl }), undefined, { adding: true });
    },
    WatchRemoved: ($: Update<typeof component>, { id }: typeof Message.cases.WatchRemoved.Type) =>
      save($, actions.Remove({ id })),
    SourceChanged: (
      $: Update<typeof component>,
      change: typeof Message.cases.SourceChanged.Type,
    ) =>
      $.model.sources.some((item) => item.id === change.id) ? save($, actions.Source(change)) : $,
    PreferenceTyped: (
      $: Update<typeof component>,
      { field: key, raw }: typeof Message.cases.PreferenceTyped.Type,
    ) => $.evolve({ drafts: { ...$.model.drafts, [key]: raw } }),
    PreferenceCommitted: (
      $: Update<typeof component>,
      { field: key, raw }: typeof Message.cases.PreferenceCommitted.Type,
    ) =>
      raw === preferenceText(key, $.model.preferences)
        ? $
        : save($, actions.Preferences(), { field: key, raw }),
    OptionsChanged: (
      $: Update<typeof component>,
      { value }: typeof Message.cases.OptionsChanged.Type,
    ) =>
      save(
        $,
        actions.Preferences(),
        { value },
        {
          preferences: { ...$.model.preferences, ...value },
        },
      ),
    PullRequested: ($: Update<typeof component>) =>
      $.model.pull?.running || $.model.pulling
        ? $
        : save($, actions.Pull(), undefined, { pulling: true }),
    Saved: (
      $: Update<typeof component>,
      { operation, problem, edit, section, target }: typeof Message.cases.Saved.Type,
    ) => {
      const fieldName = edit?.field;
      const drafts = { ...$.model.drafts };
      if (!problem && fieldName && drafts[fieldName] === edit?.raw) {
        const current = { ...$.model.preferences, ...preferenceChange(fieldName, edit?.raw ?? '') };
        drafts[fieldName] = preferenceText(fieldName, current);
      }
      return $.evolve({
        // SaveWatching runs in order. A completion retires only the oldest save.
        ...saveFeedback($.model.pendingSaves.slice(1), $.model.saveProblems, {
          section,
          target,
          text: problem,
        }),
        drafts,
        ...(operation === 'Add'
          ? { adding: false, ...(problem ? {} : { name: '', link: '' }) }
          : {}),
        ...(operation === 'Pull' ? { pulling: false } : {}),
      });
    },
  },
  subscriptions: component.subscriptions(() => [
    Subscription.make('studio-watches', watchedCompaniesState),
    Subscription.make(
      'studio-preferences',
      JobsClient.preferences.pipe(
        Stream.map((preferences) => Message.PreferencesRead({ preferences })),
      ),
    ),
    Subscription.make(
      'studio-sources',
      JobsClient.sources.pipe(Stream.map((sources) => Message.SourcesRead({ sources }))),
    ),
    Subscription.make(
      'studio-pull',
      JobsClient.pull.pipe(Stream.map((value) => Message.PullRead({ pull: value ?? null }))),
    ),
  ]),
};
