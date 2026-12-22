import * as Expand from '@features/studio/model/companies-expand';
import * as Filters from '@features/studio/model/companies-filters';
import * as Work from '@features/studio/model/jobs-screen';
import type { Update } from '@repo/application/ui/update';
import * as BoardIndex from '@repo/jobs/contract/board-index';
import * as Search from '@repo/jobs/contract/board-search';
import * as Boards from '@repo/jobs/contract/boards';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import * as Query from '@repo/jobs/types/studio-query';
import * as JobsClient from '@repo/jobs/ui/client';
import * as JobsHttp from '@repo/jobs/ui/http';
import * as Fields from '@repo/sync/contract/fields';
import type * as Sync from '@repo/sync/ui/client';
import * as StudioHttp from '@repo/sync/ui/studio-http';
import { Effect, Layer, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

const sort = Schema.Literals(Query.companySorts);
const size = Schema.Literals(['', ...Metadata.sizeBands]);
const choice = Schema.Literals(['', 'yes', 'no']);
const searchView = Schema.Literals(['companies', 'jobs']);
const openingPageSchema = Schema.declare((value): value is Search.BoardOpeningSearchResult =>
  Fields.matches(Search.boardOpeningSearchFields, value),
);
const boardIndex = Schema.declare(BoardIndex.boardIndexRecord.is);
const { action, indexedOpening, result, SaveCompanies, watchChange } = Expand;

class ReadCompanyBoard extends Command.Service<ReadCompanyBoard>()('StudioJobs/ReadCompanyBoard', {
  args: { boardUrl: Schema.String },
  success: Expand.boardEntrySchema,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      StudioHttp.StudioHttp,
      (http) =>
        ({ boardUrl }: { readonly boardUrl: string }) =>
          Expand.fetchCompanyBoard(boardUrl).pipe(
            Effect.provideService(StudioHttp.StudioHttp, http),
          ),
    ),
  );
}

export const Message = UiSchema.TaggedEnum({
  Typed: {
    field: Schema.Literals(['companyQuery', 'sector', 'keywords', 'place']),
    value: Schema.String,
  },
  Filtered: { field: Schema.Literals(['watched', 'hasOpenings']), value: choice },
  Sized: { size },
  Sorted: { sort },
  HeaderSorted: { column: Schema.Literals(['name', 'size']) },
  OpeningFiltered: {
    field: Schema.Literals(['workplace', 'posted', 'openingSort']),
    value: Schema.String,
  },
  Toggled: {
    field: Schema.Literals(['softwareOnly', 'hasPay', 'expandedSoftwareOnly']),
    checked: Schema.Boolean,
  },
  Reset: { view: searchView },
  ChangedPage: { forward: Schema.Boolean },
  ChangedOpeningPage: { page: Schema.Int },
  Retried: {},
  Expanded: { companyId: Schema.String, boardUrl: Schema.String, provider: Schema.String },
  BoardLoaded: { boardUrl: Schema.String, entry: Expand.boardEntrySchema },
  CompaniesRead: {
    key: Schema.String,
    page: Schema.NullOr(Query.companiesPage),
    problem: Schema.String,
  },
  OpeningsRead: {
    key: Schema.String,
    page: Schema.NullOr(openingPageSchema),
    problem: Schema.String,
  },
  MatchesRead: {
    key: Schema.String,
    result: Schema.NullOr(Expand.boardCompaniesPayload),
  },
  IndexRead: { index: Schema.NullOr(boardIndex) },
  WatchChanged: watchChange.fields,
  TrackRequested: { opening: indexedOpening },
  IndexRequested: {},
  Saved: { ...result.fields, action },
});

const browseFields = {
  companyQuery: Schema.String,
  sector: Schema.String,
  size,
  sort,
  dir: Schema.Literals(['asc', 'desc']),
  watched: choice,
  hasOpenings: choice,
  keywords: Schema.String,
  place: Schema.String,
  workplace: Schema.String,
  posted: Schema.String,
  openingSort: Schema.String,
  hasPay: Schema.Boolean,
  softwareOnly: Schema.Boolean,
};
const model = Schema.Struct({
  ...browseFields,
  history: Work.cursors,
  openingPage: Schema.Int,
  revision: Schema.Int,
  directory: Schema.NullOr(Query.companiesPage),
  directoryKey: Schema.String,
  directoryProblem: Schema.String,
  openings: Schema.NullOr(openingPageSchema),
  openingsKey: Schema.String,
  openingsProblem: Schema.String,
  matches: Schema.NullOr(Expand.boardCompaniesPayload),
  matchesKey: Schema.String,
  expanded: Schema.Array(Schema.String),
  expandedSoftwareOnly: Schema.Boolean,
  boards: Schema.Record(Schema.String, Expand.boardEntrySchema),
  knownNames: Schema.Record(Schema.String, Schema.String),
  index: Schema.NullOr(boardIndex),
  pending: Schema.Boolean,
  status: Schema.String,
  tracked: Schema.Record(Schema.String, Schema.String),
});

const defaultDirectory = {
  companyQuery: '',
  sector: '',
  size: '',
  sort: 'recent',
  dir: 'desc',
  watched: '',
  hasOpenings: '',
  history: [],
} satisfies Pick<
  typeof model.Type,
  'companyQuery' | 'sector' | 'size' | 'sort' | 'dir' | 'watched' | 'hasOpenings' | 'history'
>;
const defaultOpenings = {
  keywords: '',
  place: '',
  workplace: 'all',
  posted: 'any',
  openingSort: 'newest:desc',
  hasPay: false,
  softwareOnly: false,
  openingPage: 0,
};

function bool(value: typeof choice.Type) {
  return value === '' ? undefined : value === 'yes';
}

function companyQueryOf(state: typeof model.Type): Query.CompaniesQuery {
  return {
    q: state.companyQuery.trim(),
    sector: state.sector.trim(),
    size: state.size || undefined,
    sort: state.sort,
    dir: state.dir,
    watched: bool(state.watched),
    hasOpenings: bool(state.hasOpenings),
    cursor: state.history.at(-1),
    limit: Work.pageSize,
  };
}

export function openingsQueryOf(
  input: Pick<
    typeof model.Type,
    | 'keywords'
    | 'place'
    | 'workplace'
    | 'posted'
    | 'openingSort'
    | 'openingPage'
    | 'hasPay'
    | 'softwareOnly'
  >,
): Search.BoardSearchQuery {
  const sortParts = Filters.parseOpeningSortOption(input.openingSort);
  return {
    q: [input.keywords.trim(), input.place.trim()].filter(Boolean).join(' '),
    workplace: input.workplace,
    posted: input.posted,
    sort: sortParts.sortBy,
    dir: sortParts.sortDir,
    page: input.openingPage,
    pageSize: Work.pageSize,
    hasPay: input.hasPay,
    softwareOnly: input.softwareOnly,
  };
}

export const directoryKeyOf = (state: typeof model.Type) => JSON.stringify(companyQueryOf(state));
export const openingsKeyOf = (state: typeof model.Type) => JSON.stringify(openingsQueryOf(state));
export const openingKey = (opening: Pick<Search.IndexedOpening, 'boardId' | 'id'>) =>
  JSON.stringify([opening.boardId, opening.id]);

export const definition = {
  name: 'CompaniesScreen',
  props: Schema.Struct({ view: Schema.optionalKey(Schema.String), pulseVersion: Schema.Int }),
  model,
  message: Message,
};
const component = Component.define(definition);
export const layers = Layer.merge(SaveCompanies.layer, ReadCompanyBoard.layer);

function save(request: typeof action.Type) {
  return SaveCompanies.make({ action: request }).pipe(
    Command.map((saved) => Message.Saved({ ...saved, action: request })),
  );
}

export const logic = {
  init: component.init(() => ({
    ...defaultDirectory,
    ...defaultOpenings,
    revision: 0,
    directory: null,
    directoryKey: '',
    directoryProblem: '',
    openings: null,
    openingsKey: '',
    openingsProblem: '',
    matches: null,
    matchesKey: '',
    expanded: [],
    expandedSoftwareOnly: false,
    boards: {},
    knownNames: {},
    index: null,
    pending: false,
    status: '',
    tracked: {},
  })),
  update: {
    Typed: ($: Update<typeof component>, { field, value }: typeof Message.cases.Typed.Type) =>
      $.evolve(
        field === 'companyQuery' || field === 'sector'
          ? { [field]: value, history: [] }
          : { [field]: value, openingPage: 0 },
      ),
    Filtered: ($: Update<typeof component>, { field, value }: typeof Message.cases.Filtered.Type) =>
      $.evolve({ [field]: value, history: [] }),
    Sized: ($: Update<typeof component>, { size: value }: typeof Message.cases.Sized.Type) =>
      $.evolve({ size: value, history: [] }),
    Sorted: ($: Update<typeof component>, { sort: value }: typeof Message.cases.Sorted.Type) =>
      $.evolve({ sort: value, dir: value === 'name' ? 'asc' : 'desc', history: [] }),
    HeaderSorted: (
      $: Update<typeof component>,
      { column }: typeof Message.cases.HeaderSorted.Type,
    ) => {
      let nextDir: 'asc' | 'desc' = column === 'name' ? 'asc' : 'desc';
      if ($.model.sort === column) {
        nextDir = $.model.dir === 'asc' ? 'desc' : 'asc';
      }
      return $.evolve({ sort: column, dir: nextDir, history: [] });
    },
    OpeningFiltered: (
      $: Update<typeof component>,
      { field, value }: typeof Message.cases.OpeningFiltered.Type,
    ) => $.evolve({ [field]: value, openingPage: 0 }),
    Toggled: (
      $: Update<typeof component>,
      { field, checked }: typeof Message.cases.Toggled.Type,
    ) =>
      field === 'expandedSoftwareOnly'
        ? $.evolve({ expandedSoftwareOnly: checked })
        : $.evolve({ [field]: checked, openingPage: 0 }),
    Reset: ($: Update<typeof component>, { view }: typeof Message.cases.Reset.Type) =>
      view === 'jobs'
        ? $.evolve(defaultOpenings)
        : $.evolve({
            ...defaultDirectory,
            expandedSoftwareOnly: false,
            softwareOnly: false,
            matches: null,
            matchesKey: '',
          }),
    ChangedPage: (
      $: Update<typeof component>,
      { forward }: typeof Message.cases.ChangedPage.Type,
    ) =>
      $.evolve({
        history: Work.moveCursor($.model.history, $.model.directory?.nextCursor ?? null, forward),
      }),
    ChangedOpeningPage: (
      $: Update<typeof component>,
      { page }: typeof Message.cases.ChangedOpeningPage.Type,
    ) => $.evolve({ openingPage: Math.max(0, page) }),
    Retried: ($: Update<typeof component>) =>
      $.evolve({ revision: $.model.revision + 1, directoryProblem: '', openingsProblem: '' }),
    Expanded: (
      $: Update<typeof component>,
      { companyId, boardUrl, provider }: typeof Message.cases.Expanded.Type,
    ) => {
      const open = $.model.expanded.includes(companyId);
      if (open) {
        return $.evolve({ expanded: $.model.expanded.filter((id) => id !== companyId) });
      }
      const nextExpanded = [...$.model.expanded, companyId];
      if (!boardUrl || $.model.boards[boardUrl]) {
        return $.evolve({ expanded: nextExpanded });
      }
      if (!Boards.boardOf(boardUrl)) {
        return $.evolve({
          expanded: nextExpanded,
          boards: {
            ...$.model.boards,
            [boardUrl]: {
              status: 'failed',
              openings: [],
              problem: `${provider || 'This board'} does not publish a public JSON feed here.`,
            },
          },
        });
      }
      return $.evolve({
        expanded: nextExpanded,
        boards: {
          ...$.model.boards,
          [boardUrl]: { status: 'loading', openings: [], problem: '' },
        },
      }).run(
        ReadCompanyBoard.make({ boardUrl }).pipe(
          Command.map((entry) => Message.BoardLoaded({ boardUrl, entry })),
        ),
      );
    },
    BoardLoaded: (
      $: Update<typeof component>,
      { boardUrl, entry }: typeof Message.cases.BoardLoaded.Type,
    ) => $.evolve({ boards: { ...$.model.boards, [boardUrl]: entry } }),
    CompaniesRead: (
      $: Update<typeof component>,
      { key, page, problem }: typeof Message.cases.CompaniesRead.Type,
    ) =>
      key === directoryKeyOf($.model)
        ? $.evolve({
            directory: page,
            directoryKey: key,
            directoryProblem: problem,
            knownNames: page
              ? Expand.nameMapFromCompanies($.model.knownNames, page.companies)
              : $.model.knownNames,
          })
        : $,
    OpeningsRead: (
      $: Update<typeof component>,
      { key, page, problem }: typeof Message.cases.OpeningsRead.Type,
    ) =>
      key === openingsKeyOf($.model)
        ? $.evolve({
            openings: page,
            openingsKey: key,
            openingsProblem: problem,
            knownNames: page
              ? Expand.nameMapFromOpenings($.model.knownNames, page.openings)
              : $.model.knownNames,
          })
        : $,
    MatchesRead: (
      $: Update<typeof component>,
      { key, result: payload }: typeof Message.cases.MatchesRead.Type,
    ) => (key === openingsKeyOf($.model) ? $.evolve({ matches: payload, matchesKey: key }) : $),
    IndexRead: ($: Update<typeof component>, { index }: typeof Message.cases.IndexRead.Type) =>
      $.evolve({ index }),
    WatchChanged: (
      $: Update<typeof component>,
      { id, name, boardUrl, watchId }: typeof Message.cases.WatchChanged.Type,
    ) =>
      $.model.pending
        ? $
        : $.evolve({ pending: true, status: 'Saving…' }).run(
            save(action.Watch({ id, name, boardUrl, watchId })),
          ),
    TrackRequested: (
      $: Update<typeof component>,
      { opening }: typeof Message.cases.TrackRequested.Type,
    ) =>
      $.model.pending
        ? $
        : $.evolve({ pending: true, status: 'Adding job…' }).run(save(action.Track({ opening }))),
    IndexRequested: ($: Update<typeof component>) =>
      $.model.pending || $.model.index?.running
        ? $
        : $.evolve({ pending: true, status: 'Starting the board index…' }).run(
            save(action.Index()),
          ),
    Saved: (
      $: Update<typeof component>,
      { problem, jobId, action: request }: typeof Message.cases.Saved.Type,
    ) =>
      $.evolve({
        pending: false,
        status: problem || (request._tag === 'Track' ? 'Job added to Jobs.' : 'All changes saved'),
        revision: $.model.revision + 1,
        tracked:
          !problem && request._tag === 'Track'
            ? { ...$.model.tracked, [openingKey(request.opening)]: jobId }
            : $.model.tracked,
      }),
  },
  subscriptions: component.subscriptions(
    ({
      model: state,
      props,
    }): ReadonlyArray<
      Subscription.Subscription<typeof Message.Type, StudioHttp.StudioHttp | Sync.ClientSync>
    > => {
      const index = Subscription.make(
        'studio-board-index',
        JobsClient.boardIndex.pipe(
          Stream.map((current) => Message.IndexRead({ index: current ?? null })),
        ),
      );
      if (props.view === 'jobs') {
        const key = openingsKeyOf(state);
        const query = openingsQueryOf(state);
        return [
          index,
          Subscription.make(
            'studio-available-jobs',
            [key, props.pulseVersion, state.revision],
            () =>
              Stream.fromEffect(
                (query.q ? Effect.sleep('200 millis') : Effect.void).pipe(
                  Effect.andThen(JobsHttp.searchBoardOpenings(query)),
                  Effect.match({
                    onSuccess: (page) => Message.OpeningsRead({ key, page, problem: '' }),
                    onFailure: () =>
                      Message.OpeningsRead({
                        key,
                        page: null,
                        problem: 'Could not search available jobs.',
                      }),
                  }),
                ),
              ),
          ),
        ];
      }
      const key = directoryKeyOf(state);
      const query = companyQueryOf(state);
      const baseSubs = [
        index,
        Subscription.make('studio-companies-page', [key, props.pulseVersion, state.revision], () =>
          Stream.fromEffect(
            (query.q || query.sector ? Effect.sleep('200 millis') : Effect.void).pipe(
              Effect.andThen(JobsHttp.queryCompanies(query)),
              Effect.match({
                onSuccess: (page) => Message.CompaniesRead({ key, page, problem: '' }),
                onFailure: () =>
                  Message.CompaniesRead({
                    key,
                    page: null,
                    problem: 'Could not read the company directory.',
                  }),
              }),
            ),
          ),
        ),
      ];
      if (!Expand.companyMatchesActive(state)) {
        return baseSubs;
      }
      const matchKey = openingsKeyOf(state);
      const matchQuery = openingsQueryOf(state);
      return [
        ...baseSubs,
        Subscription.make(
          'studio-company-matches',
          [matchKey, props.pulseVersion, state.revision],
          () =>
            Stream.fromEffect(
              JobsHttp.queryBoardCompanyMatches(matchQuery).pipe(
                Effect.match({
                  onSuccess: (payload) => Message.MatchesRead({ key: matchKey, result: payload }),
                  onFailure: () => Message.MatchesRead({ key: matchKey, result: null }),
                }),
              ),
            ),
        ),
      ];
    },
  ),
};
