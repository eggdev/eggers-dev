import * as CompanyActions from '@features/studio/model/companies-expand';
import * as Openings from '@features/studio/model/company-openings-table.model';
import * as JobAdd from '@features/studio/model/job-add-screen';
import * as Work from '@features/studio/model/jobs-screen';
import * as Routes from '@repo/application/ui/routes';
import type { Update } from '@repo/application/ui/update';
import * as Guide from '@repo/jobs/contract/apply-guide';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Query from '@repo/jobs/types/studio-query';
import * as JobsHttp from '@repo/jobs/ui/http';
import * as Fields from '@repo/sync/contract/fields';
import * as StudioHttp from '@repo/sync/ui/studio-http';
import { Effect, Layer, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

const live = Schema.declare((value): value is BoardOpenings.BoardOpenings =>
  Fields.matches(BoardOpenings.boardOpeningsFields, value),
);
const orderSchema = Schema.Literals(Openings.openingOrders.map((item) => item.value));
const listedSchema = Schema.Literals(Openings.listedPeriods.map((item) => item.value));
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
    cursor: Schema.NullOr(Schema.String),
    page: Schema.NullOr(Query.companyDetail),
    problem: Schema.String,
  },
  BoardRead: { key: Schema.String, data: Schema.NullOr(live) },
  LoadMoreJobs: {},
  LoadMoreOpenings: {},
  Filtered: {
    field: Schema.Literals(['keyword', 'department', 'workplace']),
    value: Schema.String,
  },
  Sorted: { order: orderSchema },
  Listed: { listed: listedSchema },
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
  jobsLoad: Schema.NullOr(CompanyActions.cursorLoad),
  revision: Schema.Int,
  boardRevision: Schema.Int,
  boardKey: Schema.String,
  live: Schema.NullOr(live),
  boardFailed: Schema.Boolean,
  visibilityKey: Schema.String,
  visibleOpenings: Schema.Int,
  now: Schema.Number,
  pending: Schema.Boolean,
  status: Schema.String,
  statusTarget: Schema.String,
});

export const definition = {
  name: 'CompanyScreen',
  props: Schema.Struct({
    companyId: Schema.String,
    pulseVersion: Schema.Int,
    keyword: Schema.optionalKey(Schema.String),
    department: Schema.optionalKey(Schema.String),
    workplace: Schema.optionalKey(Schema.String),
    order: Schema.optionalKey(Schema.String),
    listed: Schema.optionalKey(Schema.String),
  }),
  model,
  message: Message,
};
const component = Component.define(definition);
export const layers = Layer.merge(SaveCompany.layer, CompanyActions.replaceCompanySearchLayer);
export { action };

export function companyKey(id: string, pulse: number, revision: number) {
  return JSON.stringify([id, pulse, revision]);
}

export function openingFiltersOf(props: {
  keyword?: string;
  department?: string;
  workplace?: string;
  order?: string;
  listed?: string;
}): Openings.OpeningFilters {
  return {
    keyword: props.keyword ?? '',
    department: props.department ?? '',
    workplace: props.workplace ?? '',
    order: Openings.openingOrders.find((item) => item.value === props.order)?.value ?? 'newest',
    listed: Openings.listedPeriods.find((item) => item.value === props.listed)?.value ?? '',
  };
}

export function visibilityKey(companyId: string, filters: Openings.OpeningFilters) {
  return JSON.stringify([companyId, filters]);
}

function navigate($: Update<typeof component>, change: Partial<Openings.OpeningFilters>) {
  const next = { ...openingFiltersOf($.props), ...change };
  const href = Routes.WebRoute.Company.href({
    params: { id: $.props.companyId },
    search: Object.fromEntries(
      Object.entries({
        ...next,
        order: next.order === 'newest' ? '' : next.order,
      }).filter(([, value]) => value),
    ),
  });
  return $.evolve({ visibleOpenings: Openings.openingsPageSize }).run(
    CompanyActions.ReplaceCompanySearch.make({ href }).pipe(Command.asNoop),
  );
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
    jobsLoad: null,
    revision: 0,
    boardRevision: 0,
    boardKey: '',
    live: null,
    boardFailed: false,
    visibilityKey: '',
    visibleOpenings: Openings.openingsPageSize,
    now: 0,
    pending: false,
    status: '',
    statusTarget: '',
  })),
  update: {
    Received: (
      $: Update<typeof component>,
      { key, cursor, page, problem }: typeof Message.cases.Received.Type,
    ) => {
      const owner = $.props.companyId;
      if (
        key !== companyKey(owner, $.props.pulseVersion, $.model.revision) ||
        (cursor && ($.model.jobsLoad?.key !== key || $.model.jobsLoad.cursor !== cursor))
      ) {
        return $;
      }
      const previous = cursor ? $.model.detail : null;
      const detail = page
        ? {
            ...page,
            jobs: CompanyActions.appendUnique(previous?.jobs ?? [], page.jobs, (job) => job.id),
            nextCursor: page.nextCursor === cursor ? null : page.nextCursor,
          }
        : previous;
      const sameBoard =
        owner === $.model.owner &&
        boardUrlOf(detail?.company) === boardUrlOf($.model.detail?.company);
      return $.evolve({
        owner,
        jobsLoad: null,
        key,
        detail,
        problem,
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
    LoadMoreJobs: ($: Update<typeof component>) => {
      const key = companyKey($.props.companyId, $.props.pulseVersion, $.model.revision);
      const cursor = $.model.detail?.nextCursor;
      return cursor && $.model.key === key && $.model.jobsLoad?.key !== key
        ? $.evolve({ jobsLoad: { key, cursor }, problem: '' })
        : $;
    },
    LoadMoreOpenings: ($: Update<typeof component>) => {
      const key = visibilityKey($.props.companyId, openingFiltersOf($.props));
      const visible =
        $.model.visibilityKey === key ? $.model.visibleOpenings : Openings.openingsPageSize;
      return $.evolve({ visibilityKey: key, visibleOpenings: visible + Openings.openingsPageSize });
    },
    Filtered: ($: Update<typeof component>, { field, value }: typeof Message.cases.Filtered.Type) =>
      navigate($, { [field]: value }),
    Sorted: ($: Update<typeof component>, { order }: typeof Message.cases.Sorted.Type) =>
      navigate($, { order }),
    Listed: ($: Update<typeof component>, { listed }: typeof Message.cases.Listed.Type) =>
      navigate($, { listed }),
    Reset: ($: Update<typeof component>) => navigate($, Openings.emptyOpeningFilters),
    Refreshed: ($: Update<typeof component>) =>
      $.evolve({ boardRevision: $.model.boardRevision + 1 }),
    Retried: ($: Update<typeof component>) =>
      $.evolve({ revision: $.model.revision + 1, problem: '' }),
    ClockRead: ($: Update<typeof component>, { now }: typeof Message.cases.ClockRead.Type) =>
      $.evolve({ now }),
    Acted: ($: Update<typeof component>, { action: request }: typeof Message.cases.Acted.Type) =>
      $.model.pending
        ? $
        : $.evolve({
            pending: true,
            status: 'Saving…',
            statusTarget: request._tag === 'Track' ? request.openingId : request._tag,
          }).run(
            SaveCompany.make({ action: request }).pipe(
              Command.map((problem) => Message.Saved({ problem })),
            ),
          ),
    Saved: ($: Update<typeof component>, { problem }: typeof Message.cases.Saved.Type) =>
      $.evolve({
        pending: false,
        revision: $.model.revision + Number(!problem),
        status: problem || 'All changes saved',
      }),
  },
  subscriptions: component.subscriptions(({ model: state, props }) => {
    const key = companyKey(props.companyId, props.pulseVersion, state.revision);
    const url = state.owner === props.companyId ? boardUrlOf(state.detail?.company) : '';
    const readKey = boardReadKey(props.companyId, url, state.boardRevision);
    const owner = CompanyActions.pageReads(
      'studio-company',
      key,
      state.key === key && state.detail !== null,
      state.jobsLoad,
      (cursor) => JobsHttp.queryCompany(props.companyId, { cursor, limit: Work.pageSize }),
      Message.Received,
      ({ status }) =>
        status === 404
          ? 'This company could not be found in the directory.'
          : 'Could not read this company.',
    );
    const clock = Subscription.make(
      'studio-company-clock',
      Work.minuteClock.pipe(Stream.map((now) => Message.ClockRead({ now }))),
    );
    if (!url) {
      return [...owner, clock];
    }
    const query = new URLSearchParams({ url });
    return [
      ...owner,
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
