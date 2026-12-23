import * as Expand from '@features/studio/model/companies-expand';
import type { Update } from '@repo/application/ui/update';
import * as BoardIndex from '@repo/jobs/contract/board-index';
import * as Search from '@repo/jobs/contract/board-search';
import * as Boards from '@repo/jobs/contract/boards';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import * as Query from '@repo/jobs/types/studio-query';
import * as JobsClient from '@repo/jobs/ui/client';
import * as JobsHttp from '@repo/jobs/ui/http';
import * as Fields from '@repo/sync/contract/fields';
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
    field: Schema.Literals(['q', 'sector', 'keywords', 'place']),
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
  ViewSelected: { view: searchView },
  LoadMoreCompanies: {},
  LoadMoreAvailableJobs: {},
  NestedToggled: { companyId: Schema.String },
  Retried: {},
  Expanded: { companyId: Schema.String, boardUrl: Schema.String, provider: Schema.String },
  BoardLoaded: { boardUrl: Schema.String, entry: Expand.boardEntrySchema },
  CompaniesRead: {
    key: Schema.String,
    cursor: Schema.NullOr(Schema.String),
    page: Schema.NullOr(Query.companiesPage),
    problem: Schema.String,
  },
  OpeningsRead: {
    key: Schema.String,
    cursor: Schema.NullOr(Schema.String),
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

const model = Schema.Struct({
  revision: Schema.Int,
  directory: Schema.NullOr(Query.companiesPage),
  directoryKey: Schema.String,
  directoryProblem: Schema.String,
  directoryLoad: Schema.NullOr(Expand.cursorLoad),
  openings: Schema.NullOr(openingPageSchema),
  openingsKey: Schema.String,
  openingsProblem: Schema.String,
  openingsLoad: Schema.NullOr(Expand.cursorLoad),
  matches: Schema.NullOr(Expand.boardCompaniesPayload),
  matchesKey: Schema.String,
  expanded: Schema.Array(Schema.String),
  nestedMore: Schema.Array(Schema.String),
  expandedSoftwareOnly: Schema.Boolean,
  boards: Schema.Record(Schema.String, Expand.boardEntrySchema),
  knownNames: Schema.Record(Schema.String, Schema.String),
  index: Schema.NullOr(boardIndex),
  pending: Schema.Boolean,
  status: Schema.String,
  statusTarget: Schema.String,
  tracked: Schema.Record(Schema.String, Schema.String),
});

export const definition = {
  name: 'CompaniesScreen',
  props: Expand.browseProps,
  model,
  message: Message,
};
const component = Component.define(definition);
export const layers = Layer.mergeAll(
  SaveCompanies.layer,
  ReadCompanyBoard.layer,
  Expand.replaceCompanySearchLayer,
);

const { browseFilters, companyQueryOf, currentReadKey, indexedQuery, openingKey, openingsKeyOf } =
  Expand;

function navigate($: Update<typeof component>, change: Partial<Expand.BrowseSearch>) {
  return $.run(
    Expand.ReplaceCompanySearch.make({ href: Expand.browseHref($.props, change) }).pipe(
      Command.asNoop,
    ),
  );
}

const idOf = (row: Query.CompanySummary) => row.id;

function save(request: typeof action.Type) {
  return SaveCompanies.make({ action: request }).pipe(
    Command.map((saved) => Message.Saved({ ...saved, action: request })),
  );
}

export function matchKeyOf(filters: Expand.BrowseFilters, pulse: number, revision: number) {
  return JSON.stringify([openingsKeyOf(filters), pulse, revision]);
}

function acceptsRead(
  $: Update<typeof component>,
  key: string,
  cursor: string | null,
  jobs: boolean,
) {
  const filters = browseFilters($.props);
  const load = jobs ? $.model.openingsLoad : $.model.directoryLoad;
  return (
    (filters.view === 'jobs') === jobs &&
    key === currentReadKey(filters, $.props.pulseVersion, $.model.revision, jobs) &&
    (!cursor || (load?.key === key && load.cursor === cursor))
  );
}

function loadMore($: Update<typeof component>, jobs: boolean) {
  const filters = browseFilters($.props);
  const key = currentReadKey(filters, $.props.pulseVersion, $.model.revision, jobs);
  const { openings, directory, openingsKey, directoryKey, openingsLoad, directoryLoad } = $.model;
  const cursor = (jobs ? openings : directory)?.nextCursor;
  if (
    (filters.view === 'jobs') !== jobs ||
    !cursor ||
    (jobs ? openingsKey : directoryKey) !== key ||
    (jobs ? openingsLoad : directoryLoad)?.key === key
  ) {
    return $;
  }
  return $.evolve(
    jobs
      ? { openingsLoad: { key, cursor }, openingsProblem: '' }
      : { directoryLoad: { key, cursor }, directoryProblem: '' },
  );
}

export const logic = {
  init: component.init(() => ({
    revision: 0,
    directory: null,
    directoryKey: '',
    directoryProblem: '',
    directoryLoad: null,
    openings: null,
    openingsKey: '',
    openingsProblem: '',
    openingsLoad: null,
    matches: null,
    matchesKey: '',
    expanded: [],
    nestedMore: [],
    expandedSoftwareOnly: false,
    boards: {},
    knownNames: {},
    index: null,
    pending: false,
    status: '',
    statusTarget: '',
    tracked: {},
  })),
  update: {
    Typed: ($: Update<typeof component>, { field, value }: typeof Message.cases.Typed.Type) =>
      navigate($, { [field]: value }),
    Filtered: ($: Update<typeof component>, { field, value }: typeof Message.cases.Filtered.Type) =>
      navigate($, { [field]: value }),
    Sized: ($: Update<typeof component>, { size: value }: typeof Message.cases.Sized.Type) =>
      navigate($, { size: value }),
    Sorted: ($: Update<typeof component>, { sort: value }: typeof Message.cases.Sorted.Type) =>
      navigate($, { sort: value, dir: value === 'name' ? 'asc' : 'desc' }),
    HeaderSorted: (
      $: Update<typeof component>,
      { column }: typeof Message.cases.HeaderSorted.Type,
    ) => {
      const { sort: currentSort, dir } = browseFilters($.props);
      const ascending = currentSort === column ? dir === 'desc' : column === 'name';
      return navigate($, { sort: column, dir: ascending ? 'asc' : 'desc' });
    },
    OpeningFiltered: (
      $: Update<typeof component>,
      { field, value }: typeof Message.cases.OpeningFiltered.Type,
    ) => navigate($, { [field]: value }),
    Toggled: (
      $: Update<typeof component>,
      { field, checked }: typeof Message.cases.Toggled.Type,
    ) =>
      field === 'expandedSoftwareOnly'
        ? $.evolve({ expandedSoftwareOnly: checked, nestedMore: [] })
        : navigate($, { [field]: checked ? 'true' : '' }),
    ViewSelected: ($: Update<typeof component>, { view }: typeof Message.cases.ViewSelected.Type) =>
      navigate($, { view }),
    Reset: ($: Update<typeof component>, { view }: typeof Message.cases.Reset.Type) =>
      navigate($, view === 'jobs' ? Expand.defaultOpenings : Expand.defaultDirectory),
    LoadMoreCompanies: ($: Update<typeof component>) => loadMore($, false),
    LoadMoreAvailableJobs: ($: Update<typeof component>) => loadMore($, true),
    Retried: ($: Update<typeof component>) => $.evolve({ revision: $.model.revision + 1 }),
    NestedToggled: (
      $: Update<typeof component>,
      { companyId }: typeof Message.cases.NestedToggled.Type,
    ) =>
      $.evolve({
        nestedMore: $.model.nestedMore.includes(companyId)
          ? $.model.nestedMore.filter((id) => id !== companyId)
          : [...$.model.nestedMore, companyId],
      }),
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
      { key, cursor, page, problem }: typeof Message.cases.CompaniesRead.Type,
    ) => {
      if (!acceptsRead($, key, cursor, false)) {
        return $;
      }
      const previous = cursor ? $.model.directory : null;
      return $.evolve({
        directory: page
          ? {
              ...page,
              companies: Expand.appendUnique(previous?.companies ?? [], page.companies, idOf),
              nextCursor: page.nextCursor === cursor ? null : page.nextCursor,
            }
          : previous,
        directoryKey: key,
        directoryLoad: null,
        directoryProblem: problem,
        knownNames: page
          ? Expand.nameMapFromCompanies($.model.knownNames, page.companies)
          : $.model.knownNames,
      });
    },
    OpeningsRead: (
      $: Update<typeof component>,
      { key, cursor, page, problem }: typeof Message.cases.OpeningsRead.Type,
    ) => {
      if (!acceptsRead($, key, cursor, true)) {
        return $;
      }
      const previous = cursor ? $.model.openings : null;
      return $.evolve({
        openings: page
          ? {
              ...page,
              openings: Expand.appendUnique(previous?.openings ?? [], page.openings, openingKey),
              nextCursor: page.nextCursor === cursor ? null : (page.nextCursor ?? null),
            }
          : previous,
        openingsKey: key,
        openingsLoad: null,
        openingsProblem: problem,
        knownNames: page
          ? Expand.nameMapFromOpenings($.model.knownNames, page.openings)
          : $.model.knownNames,
      });
    },
    MatchesRead: (
      $: Update<typeof component>,
      { key, result: payload }: typeof Message.cases.MatchesRead.Type,
    ) =>
      key === matchKeyOf(browseFilters($.props), $.props.pulseVersion, $.model.revision)
        ? $.evolve({ matches: payload, matchesKey: key })
        : $,
    IndexRead: ($: Update<typeof component>, { index }: typeof Message.cases.IndexRead.Type) =>
      $.evolve({ index }),
    WatchChanged: (
      $: Update<typeof component>,
      { id, name, boardUrl, watchId }: typeof Message.cases.WatchChanged.Type,
    ) =>
      $.model.pending
        ? $
        : $.evolve({ pending: true, status: 'Saving…', statusTarget: id }).run(
            save(action.Watch({ id, name, boardUrl, watchId })),
          ),
    TrackRequested: (
      $: Update<typeof component>,
      { opening }: typeof Message.cases.TrackRequested.Type,
    ) =>
      $.model.pending
        ? $
        : $.evolve({ pending: true, status: 'Adding job…', statusTarget: openingKey(opening) }).run(
            save(action.Track({ opening })),
          ),
    IndexRequested: ($: Update<typeof component>) =>
      $.model.pending || $.model.index?.running
        ? $
        : $.evolve({
            pending: true,
            status: 'Starting the board index…',
            statusTarget: 'index',
          }).run(save(action.Index())),
    Saved: (
      $: Update<typeof component>,
      { problem, jobId, action: request }: typeof Message.cases.Saved.Type,
    ) =>
      $.evolve({
        pending: false,
        status: problem || (request._tag === 'Track' ? 'Job added to Jobs.' : 'All changes saved'),
        revision: $.model.revision + Number(!problem && request._tag === 'Watch'),
        tracked:
          !problem && request._tag === 'Track'
            ? { ...$.model.tracked, [openingKey(request.opening)]: jobId }
            : $.model.tracked,
      }),
  },
  subscriptions: component.subscriptions(({ model: state, props }) => {
    const filters = browseFilters(props);
    const index = Subscription.make(
      'studio-board-index',
      JobsClient.boardIndex.pipe(
        Stream.map((current) => Message.IndexRead({ index: current ?? null })),
      ),
    );
    const jobs = filters.view === 'jobs';
    const key = currentReadKey(filters, props.pulseVersion, state.revision, jobs);
    const load = jobs ? state.openingsLoad : state.directoryLoad;
    const reads = jobs
      ? Expand.pageReads(
          'studio-available-jobs',
          key,
          state.openingsKey === key && state.openings !== null,
          load,
          (cursor) => JobsHttp.searchBoardOpenings(indexedQuery(filters, cursor)),
          Message.OpeningsRead,
          () => 'Could not search available jobs.',
          Boolean(filters.keywords || filters.place),
        )
      : Expand.pageReads(
          'studio-companies-page',
          key,
          state.directoryKey === key && state.directory !== null,
          load,
          (cursor) => JobsHttp.queryCompanies({ ...companyQueryOf(filters), cursor }),
          Message.CompaniesRead,
          () => 'Could not read the company directory.',
          Boolean(filters.q || filters.sector),
        );
    if (jobs || !Expand.companyMatchesActive(filters)) {
      return [index, ...reads];
    }
    const matchKey = matchKeyOf(filters, props.pulseVersion, state.revision);
    return [
      index,
      ...reads,
      Subscription.make('studio-company-matches', matchKey, () =>
        Stream.fromEffect(
          JobsHttp.queryBoardCompanyMatches(indexedQuery(filters)).pipe(
            Effect.match({
              onSuccess: (payload) => Message.MatchesRead({ key: matchKey, result: payload }),
              onFailure: () => Message.MatchesRead({ key: matchKey, result: null }),
            }),
          ),
        ),
      ),
    ];
  }),
};
