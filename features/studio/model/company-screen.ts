import * as CompanyActions from '@features/studio/model/companies-expand';
import * as Openings from '@features/studio/model/company-openings-table.model';
import * as JobAdd from '@features/studio/model/job-add-screen';
import * as Work from '@features/studio/model/jobs-screen';
import type { Update } from '@repo/application/ui/update';
import * as Guide from '@repo/jobs/contract/apply-guide';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Query from '@repo/jobs/types/studio-query';
import * as JobsHttp from '@repo/jobs/ui/http';
import * as Fields from '@repo/sync/contract/fields';
import * as StudioHttp from '@repo/sync/ui/studio-http';
import { Effect, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

const live = Schema.declare((value): value is BoardOpenings.BoardOpenings =>
  Fields.matches(BoardOpenings.boardOpeningsFields, value),
);
const order = Schema.Literals(Openings.openingOrders.map((item) => item.value));
const listed = Schema.Literals(Openings.listedPeriods.map((item) => item.value));
const filters = Schema.Struct({
  keyword: Schema.String,
  department: Schema.String,
  workplace: Schema.String,
  order,
  listed,
});
const action = UiSchema.TaggedEnum({
  Watch: CompanyActions.watchChange.fields,
  Guide: { company: Schema.String, careersUrl: Schema.String },
  Track: {
    boardUrl: Schema.String,
    openingId: Schema.String,
    company: Schema.String,
    title: Schema.String,
    place: Schema.String,
    url: Schema.String,
    matchByName: Schema.optionalKey(Schema.Boolean),
  },
});
class SaveCompany extends Command.Service<SaveCompany>()('StudioJobs/SaveCompany', {
  args: { action },
  success: Schema.String,
}) {
  static readonly layer = this.toLayer(
    Work.withSyncClient(({ action: request }) =>
      action.match(request, {
        Watch: CompanyActions.toggleCompany,
        Guide: ({ company, careersUrl }) =>
          Work.runStudioCommand(Guide.checkCompanyApply, { company, careersUrl, force: true }),
        Track: ({ boardUrl, openingId, company, title, place, url, matchByName }) =>
          Effect.gen(function* () {
            const id = yield* JobAdd.newJobId;
            const board = Boards.boardOf(boardUrl);
            return yield* Work.runStudioCommand(Jobs.addJob, {
              id,
              url,
              read: Boolean(board && openingId),
              ...(board && openingId ? { readUrl: Boards.postingUrlOf(board, openingId) } : {}),
              ...(matchByName === undefined ? {} : { matchByName }),
              company,
              title,
              place,
            });
          }),
      }),
    ),
  );
}

export const Message = UiSchema.TaggedEnum({
  Received: {
    key: Schema.String,
    detail: Schema.NullOr(Query.companyDetail),
    problem: Schema.String,
  },
  BoardRead: { key: Schema.String, data: Schema.NullOr(live) },
  ChangedPage: { forward: Schema.Boolean },
  OpeningsPaged: { page: Schema.Int },
  Filtered: {
    field: Schema.Literals(['keyword', 'department', 'workplace']),
    value: Schema.String,
  },
  Sorted: { order },
  Listed: { listed },
  Reset: {},
  Refreshed: {},
  Retried: {},
  ClockRead: { now: Schema.Number },
  Acted: { action },
  Saved: { problem: Schema.String },
});

const model = Schema.Struct({
  owner: Schema.String,
  key: Schema.String,
  detail: Schema.NullOr(Query.companyDetail),
  problem: Schema.String,
  history: Work.cursors,
  revision: Schema.Int,
  boardRevision: Schema.Int,
  boardKey: Schema.String,
  live: Schema.NullOr(live),
  boardFailed: Schema.Boolean,
  filters,
  openingsPage: Schema.Int,
  now: Schema.Number,
  pending: Schema.Boolean,
  status: Schema.String,
});

export const definition = {
  name: 'CompanyScreen',
  props: Schema.Struct({ companyId: Schema.String, pulseVersion: Schema.Int }),
  model,
  message: Message,
};
const component = Component.define(definition);
export const layers = SaveCompany.layer;
export { action };

const savedCompanyFilters = new Map<
  string,
  { readonly filters: typeof filters.Type; readonly page: number }
>();

export function companyKey(id: string, history: ReadonlyArray<string>) {
  return JSON.stringify([id, history.at(-1)]);
}

export function companyHistory(id: string, state: Pick<typeof model.Type, 'owner' | 'history'>) {
  return state.owner === id ? state.history : [];
}

export function boardUrlOf(company: Query.CompanySummary | undefined) {
  const board = Boards.boardOf(company?.board?.url ?? '');
  return board ? Boards.boardUrlOf(board) : '';
}

export function boardReadKey(companyId: string, url: string, revision: number) {
  return JSON.stringify([companyId, url, revision]);
}

export const logic = {
  init: component.init(() => ({
    owner: '',
    key: '',
    detail: null,
    problem: '',
    history: [],
    revision: 0,
    boardRevision: 0,
    boardKey: '',
    live: null,
    boardFailed: false,
    filters: Openings.emptyOpeningFilters,
    openingsPage: 0,
    now: 0,
    pending: false,
    status: '',
  })),
  update: {
    Received: (
      $: Update<typeof component>,
      { key, detail, problem }: typeof Message.cases.Received.Type,
    ) => {
      const owner = $.props.companyId;
      const history = companyHistory(owner, $.model);
      if (key !== companyKey(owner, history)) {
        return $;
      }
      const sameBoard =
        owner === $.model.owner &&
        boardUrlOf(detail?.company) === boardUrlOf($.model.detail?.company);
      const restored = owner === $.model.owner ? undefined : savedCompanyFilters.get(owner);
      return $.evolve({
        owner,
        history,
        key,
        detail,
        problem,
        ...(restored ? { filters: restored.filters, openingsPage: restored.page } : {}),
        ...(sameBoard ? {} : { live: null, boardKey: '', boardRevision: 0, boardFailed: false }),
      });
    },
    BoardRead: (
      $: Update<typeof component>,
      { key, data }: typeof Message.cases.BoardRead.Type,
    ) => {
      const url = boardUrlOf($.model.detail?.company);
      if (
        $.model.owner !== $.props.companyId ||
        key !== boardReadKey($.props.companyId, url, $.model.boardRevision)
      ) {
        return $;
      }
      return $.evolve({ boardKey: key, boardFailed: !data, live: data ?? $.model.live });
    },
    ChangedPage: (
      $: Update<typeof component>,
      { forward }: typeof Message.cases.ChangedPage.Type,
    ) =>
      $.evolve({
        history: Work.moveCursor($.model.history, $.model.detail?.nextCursor ?? null, forward),
      }),
    OpeningsPaged: (
      $: Update<typeof component>,
      { page }: typeof Message.cases.OpeningsPaged.Type,
    ) => {
      savedCompanyFilters.set($.props.companyId, { filters: $.model.filters, page });
      return $.evolve({ openingsPage: page });
    },
    Filtered: (
      $: Update<typeof component>,
      { field, value }: typeof Message.cases.Filtered.Type,
    ) => {
      const next = { ...$.model.filters, [field]: value };
      savedCompanyFilters.set($.props.companyId, { filters: next, page: 0 });
      return $.evolve({ filters: next, openingsPage: 0 });
    },
    Sorted: ($: Update<typeof component>, change: typeof Message.cases.Sorted.Type) => {
      const next = { ...$.model.filters, order: change.order };
      savedCompanyFilters.set($.props.companyId, { filters: next, page: 0 });
      return $.evolve({ filters: next, openingsPage: 0 });
    },
    Listed: ($: Update<typeof component>, change: typeof Message.cases.Listed.Type) => {
      const next = { ...$.model.filters, listed: change.listed };
      savedCompanyFilters.set($.props.companyId, { filters: next, page: 0 });
      return $.evolve({ filters: next, openingsPage: 0 });
    },
    Reset: ($: Update<typeof component>) => {
      savedCompanyFilters.delete($.props.companyId);
      return $.evolve({ filters: Openings.emptyOpeningFilters, openingsPage: 0 });
    },
    Refreshed: ($: Update<typeof component>) =>
      $.evolve({ boardRevision: $.model.boardRevision + 1 }),
    Retried: ($: Update<typeof component>) =>
      $.evolve({ revision: $.model.revision + 1, problem: '' }),
    ClockRead: ($: Update<typeof component>, { now }: typeof Message.cases.ClockRead.Type) =>
      $.evolve({ now }),
    Acted: ($: Update<typeof component>, { action: request }: typeof Message.cases.Acted.Type) =>
      $.model.pending
        ? $
        : $.evolve({ pending: true, status: 'Saving…' }).run(
            SaveCompany.make({ action: request }).pipe(
              Command.map((problem) => Message.Saved({ problem })),
            ),
          ),
    Saved: ($: Update<typeof component>, { problem }: typeof Message.cases.Saved.Type) =>
      $.evolve({
        pending: false,
        revision: $.model.revision + 1,
        status: problem || 'All changes saved',
      }),
  },
  subscriptions: component.subscriptions(({ model: state, props }) => {
    const history = companyHistory(props.companyId, state);
    const key = companyKey(props.companyId, history);
    const url = state.owner === props.companyId ? boardUrlOf(state.detail?.company) : '';
    const readKey = boardReadKey(props.companyId, url, state.boardRevision);
    const owner = Subscription.make(
      'studio-company',
      [key, props.pulseVersion, state.revision],
      () =>
        Stream.fromEffect(
          JobsHttp.queryCompany(props.companyId, {
            cursor: history.at(-1),
            limit: Work.pageSize,
          }).pipe(
            Effect.match({
              onSuccess: (detail) => Message.Received({ key, detail, problem: '' }),
              onFailure: (error) =>
                Message.Received({
                  key,
                  detail: null,
                  problem:
                    error.status === 404
                      ? 'This company could not be found in the directory.'
                      : 'Could not read this company.',
                }),
            }),
          ),
        ),
    );
    const clock = Subscription.make(
      'studio-company-clock',
      Work.minuteClock.pipe(Stream.map((now) => Message.ClockRead({ now }))),
    );
    if (!url) {
      return [owner, clock];
    }
    const query = new URLSearchParams({ url });
    return [
      owner,
      clock,
      Subscription.make('studio-company-board', readKey, () =>
        Stream.fromEffect(
          StudioHttp.StudioHttp.pipe(
            Effect.flatMap((http) =>
              http.getJson(`${BoardOpenings.readBoardOpenings.path}?${query}`, live),
            ),
            Effect.match({
              onSuccess: (data) => Message.BoardRead({ key: readKey, data }),
              onFailure: () => Message.BoardRead({ key: readKey, data: null }),
            }),
          ),
        ),
      ),
    ];
  }),
};
