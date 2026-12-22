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

const actions = UiSchema.TaggedEnum({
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
class SaveWatching extends Command.Service<SaveWatching>()('StudioJobs/SaveWatching', {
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

export const Message = UiSchema.TaggedEnum({
  CompaniesRead: { companies: Schema.Array(company) },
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
    edit: Schema.optionalKey(preferenceEdit),
  },
});
const model = Schema.Struct({
  companies: Schema.Array(company),
  preferences: full,
  drafts: draft,
  sources: Schema.Array(source),
  pull: Schema.NullOr(pull),
  name: Schema.String,
  link: Schema.String,
  status: Schema.String,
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

function save(request: typeof actions.Type, edit?: typeof preferenceEdit.Type) {
  return SaveWatching.make({ request, ...(edit && { edit }) }).pipe(
    Command.map((problem) =>
      Message.Saved({ problem, operation: request._tag, ...(edit && { edit }) }),
    ),
  );
}

export const logic = {
  init: component.init((): typeof model.Type => ({
    companies: [],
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
    status: '',
    adding: false,
    pulling: false,
  })),
  update: {
    CompaniesRead: (
      $: Update<typeof component>,
      { companies }: typeof Message.cases.CompaniesRead.Type,
    ) => $.evolve({ companies }),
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
        return $.evolve({ status: problem || 'Paste the link to the job board.' });
      }
      const boardUrl = Boards.boardUrlOf(board);
      const duplicate = $.model.companies.some((item) => item.boardUrl === boardUrl);
      if (duplicate) {
        return $.evolve({ status: 'You already watch this company.' });
      }
      const name = $.model.name.trim() || board.name;
      return $.evolve({ status: 'Saving…', adding: true }).run(
        save(actions.Add({ name, boardUrl })),
      );
    },
    WatchRemoved: ($: Update<typeof component>, { id }: typeof Message.cases.WatchRemoved.Type) =>
      $.evolve({ status: 'Saving…' }).run(save(actions.Remove({ id }))),
    SourceChanged: (
      $: Update<typeof component>,
      change: typeof Message.cases.SourceChanged.Type,
    ) =>
      $.model.sources.some((item) => item.id === change.id)
        ? $.evolve({ status: 'Saving…' }).run(save(actions.Source(change)))
        : $,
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
        : $.evolve({ status: 'Saving…' }).run(save(actions.Preferences(), { field: key, raw })),
    OptionsChanged: (
      $: Update<typeof component>,
      { value }: typeof Message.cases.OptionsChanged.Type,
    ) =>
      $.evolve({ preferences: { ...$.model.preferences, ...value }, status: 'Saving…' }).run(
        save(actions.Preferences(), { value }),
      ),
    PullRequested: ($: Update<typeof component>) =>
      $.model.pull?.running || $.model.pulling
        ? $
        : $.evolve({
            status: 'Requesting a pull…',
            pulling: true,
          }).run(save(actions.Pull())),
    Saved: (
      $: Update<typeof component>,
      { operation, problem, edit }: typeof Message.cases.Saved.Type,
    ) => {
      const fieldName = edit?.field;
      const drafts = { ...$.model.drafts };
      if (!problem && fieldName && drafts[fieldName] === edit?.raw) {
        const current = { ...$.model.preferences, ...preferenceChange(fieldName, edit?.raw ?? '') };
        drafts[fieldName] = preferenceText(fieldName, current);
      }
      return $.evolve({
        status: problem || 'All changes saved',
        drafts,
        ...(operation === 'Add'
          ? { adding: false, ...(problem ? {} : { name: '', link: '' }) }
          : {}),
        ...(operation === 'Pull' ? { pulling: false } : {}),
      });
    },
  },
  subscriptions: component.subscriptions(() => [
    Subscription.make(
      'studio-watches',
      JobsClient.watchedCompanies.pipe(
        Stream.map((companies) => Message.CompaniesRead({ companies })),
      ),
    ),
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
