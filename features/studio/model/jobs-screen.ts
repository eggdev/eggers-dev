import * as JobList from '@features/studio/model/jobs-list';
import * as Routes from '@repo/application/ui/routes';
import type { Update } from '@repo/application/ui/update';
import * as Applications from '@repo/jobs/contract/applications';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Query from '@repo/jobs/types/studio-query';
import * as JobsClient from '@repo/jobs/ui/client';
import * as JobsHttp from '@repo/jobs/ui/http';
import type * as SyncCommand from '@repo/sync/contract/command';
import type * as Fields from '@repo/sync/contract/fields';
import * as SyncClient from '@repo/sync/ui/client';
import { Clock, Effect, Option, Schedule, Schema, Stream } from 'effect';
import { Command, Component, Router, Subscription, UiSchema } from 'effect/ui';

export const pageSize = 25;
export const stageSchema = Schema.Literals(Applications.stages);
export const minuteClock = Stream.fromEffectSchedule(
  Clock.currentTimeMillis,
  Schedule.spaced('1 minute'),
);

export function appendRows<Row extends { readonly id: string }>(
  rows: ReadonlyArray<Row>,
  more: ReadonlyArray<Row>,
): ReadonlyArray<Row> {
  const seen = new Set(rows.map(({ id }) => id));
  const appended = [...rows];
  for (const row of more) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      appended.push(row);
    }
  }
  return appended;
}

export function runStudioCommand<F extends Fields.Fields>(
  command: { readonly name: string; readonly input: F; readonly waits: SyncCommand.Waits },
  input: Fields.CallOf<F>,
) {
  return Effect.gen(function* () {
    const pool = yield* SyncClient.ClientSync;
    const id = yield* JobsClient.runCommand(command, input);
    const settled = SyncClient.watchSnapshot(
      () => {
        const last = pool.lastRejection();
        if (last?.transactionId === id) {
          return last.reason;
        }
        return pool.isPending(id) ? null : '';
      },
      (changed) => {
        const stopPending = pool.onPending(changed);
        const stopRejection = pool.watchRejection(changed);
        return () => {
          stopPending();
          stopRejection();
        };
      },
    );
    const result = yield* settled.pipe(
      Stream.filter((reason) => reason !== null),
      Stream.runHead,
    );
    return Option.getOrElse(result, () => '');
  });
}

export function withSyncClient<Args, A, R>(
  run: (args: Args) => Effect.Effect<A, never, SyncClient.ClientSync | R>,
) {
  return Effect.map(
    SyncClient.ClientSync,
    (pool) => (args: Args) => run(args).pipe(Effect.provideService(SyncClient.ClientSync, pool)),
  );
}

const searchFields = {
  stage: Schema.optionalKey(Schema.String),
  order: Schema.optionalKey(Schema.String),
  q: Schema.optionalKey(Schema.String),
  pick: Schema.optionalKey(Schema.String),
};
const search = Schema.Struct(searchFields);

function jobsHref({ stage, order, q, pick }: typeof search.Type) {
  return Routes.WebRoute.Jobs.href({
    search: {
      ...(stage && stage !== 'all' ? { stage } : {}),
      ...(order && order !== 'fit' ? { order } : {}),
      ...(q?.trim() ? { q: q.trim() } : {}),
      ...(pick ? { pick } : {}),
    },
  });
}

export const action = UiSchema.TaggedEnum({
  Navigate: { href: Schema.String },
  JobFilters: { patch: search },
  ApplicationFilter: { status: Schema.Literals(Query.applicationFilters) },
  SetStage: { id: Schema.String, stage: stageSchema },
});

export class JobsAction extends Command.Service<JobsAction>()('StudioJobs/Action', {
  args: { action },
  success: Schema.String,
}) {
  static readonly layer = this.toLayer(
    Effect.all([SyncClient.ClientSync, Router.Router]).pipe(
      Effect.map(
        ([pool, router]) =>
          ({ action: request }) =>
            action.match(request, {
              Navigate: ({ href }) => router.navigate(href).pipe(Effect.as('')),
              JobFilters: ({ patch }) =>
                Effect.suspend(() => {
                  const route = Routes.WebRoute.parse(router.location().url);
                  if (Option.isNone(route) || route.value._tag !== 'Jobs') {
                    return Effect.succeed('');
                  }
                  const href = jobsHref({ ...route.value.search, ...patch });
                  return router.navigate(href, { replace: true }).pipe(Effect.as(''));
                }),
              ApplicationFilter: ({ status }) =>
                router.location().route._tag === 'JobApplications'
                  ? router
                      .navigate(Routes.WebRoute.JobApplications.href({ search: { status } }), {
                        replace: true,
                      })
                      .pipe(Effect.as(''))
                  : Effect.succeed(''),
              SetStage: ({ id, stage }) =>
                runStudioCommand(Jobs.setStage, { id, stage }).pipe(
                  Effect.provideService(SyncClient.ClientSync, pool),
                ),
            }),
      ),
    ),
  );
}

export const actionLayer = JobsAction.layer;
export const navigate = (href: string) =>
  JobsAction.make({ action: action.Navigate({ href }) }).pipe(Command.asNoop);

export const filterApplications = (status: Query.ApplicationFilter) =>
  JobsAction.make({ action: action.ApplicationFilter({ status }) }).pipe(Command.asNoop);

const sortSchema = Schema.Literals(Query.jobSorts);
const recommendation = Schema.Literals(['', ...Jobs.recommendations]);
export const stages: ReadonlyArray<JobList.JobFilter> = [
  ...JobList.jobFilters,
  { id: 'offer', label: 'Offer', stage: 'Offer' },
];
const sorts: globalThis.Record<(typeof Query.jobSorts)[number], string> = {
  fit: 'Best fit',
  score: 'Fit score',
  newest: 'Newest',
  oldest: 'Oldest',
  updated: 'Recently updated',
  title: 'Title',
  company: 'Company',
  followUp: 'Follow-up date',
};
export const sortOptions = Query.jobSorts.map((value) => ({ value, label: sorts[value] }));

export function isOpenFilter(stage: string | undefined) {
  return !stage || stage === 'all' || stage === 'flagged';
}

export function jobQueryOf(
  stage: string | undefined,
  order: string | undefined,
  q: string,
  pick: '' | Jobs.Recommendation,
  cursor?: string,
): Query.JobsQuery {
  const filter = stages.find((item) => item.id === stage?.toLowerCase());
  return {
    limit: pageSize,
    cursor,
    q: q.trim(),
    stage: filter?.stage,
    excludeClosed: isOpenFilter(filter?.id) ? true : undefined,
    recommendation: pick || undefined,
    hasAlerts: filter?.id === 'flagged' ? true : undefined,
    sort: Query.jobSorts.find((sort) => sort === order) ?? 'fit',
  };
}

export const Message = UiSchema.TaggedEnum({
  FiltersChanged: { patch: search },
  LoadMore: { key: Schema.String, cursor: Schema.String },
  Retried: {},
  Received: {
    key: Schema.String,
    cursor: Schema.NullOr(Schema.String),
    page: Schema.NullOr(Query.jobsPage),
    problem: Schema.String,
  },
  Staged: { id: Schema.String, stage: stageSchema },
  Saved: { problem: Schema.String },
  ClockRead: { now: Schema.Number },
});

const props = Schema.Struct({ ...searchFields, pulseVersion: Schema.Int });
const model = Schema.Struct({
  jobs: Query.jobsPage.fields.jobs,
  nextCursor: Schema.NullOr(Schema.String),
  total: Schema.Int,
  stageCounts: Schema.NullOr(Query.jobsPage.fields.stageCounts),
  alertCount: Schema.Int,
  loadingMore: Schema.Boolean,
  key: Schema.String,
  problem: Schema.String,
  moreProblem: Schema.String,
  revision: Schema.Int,
  pending: Schema.Boolean,
  saveStatus: Schema.String,
  now: Schema.Number,
});

export function filtersOf(p: typeof props.Type) {
  return {
    stage: stages.find((item) => item.id === p.stage?.toLowerCase())?.id ?? 'all',
    sort: sortSchema.literals.find((item) => item === p.order) ?? 'fit',
    q: p.q ?? '',
    pick: recommendation.literals.find((item) => item === p.pick) ?? '',
  };
}

export function requestOf(p: typeof props.Type, state: typeof model.Type) {
  const { stage, sort, q, pick } = filtersOf(p);
  const query = jobQueryOf(stage, sort, q, pick);
  return { query, key: JSON.stringify([query, p.pulseVersion, state.revision]) };
}

export const definition = { name: 'JobsScreen', props, model, message: Message };
const component = Component.define(definition);
export const layers = JobsAction.layer;

function readPage(query: Query.JobsQuery, key: string, cursor: string | null) {
  return Stream.fromEffect(
    JobsHttp.queryJobs({ ...query, cursor: cursor ?? undefined }).pipe(
      Effect.match({
        onSuccess: (page) => Message.Received({ key, cursor, page, problem: '' }),
        onFailure: () =>
          Message.Received({ key, cursor, page: null, problem: 'Could not read jobs.' }),
      }),
    ),
  );
}

export const logic = {
  init: component.init((): typeof model.Type => ({
    jobs: [],
    nextCursor: null,
    total: 0,
    stageCounts: null,
    alertCount: 0,
    loadingMore: false,
    key: '',
    problem: '',
    moreProblem: '',
    revision: 0,
    pending: false,
    saveStatus: '',
    now: 0,
  })),
  update: {
    ClockRead: ($: Update<typeof component>, { now }: typeof Message.cases.ClockRead.Type) =>
      $.evolve({ now }),
    FiltersChanged: (
      $: Update<typeof component>,
      { patch }: typeof Message.cases.FiltersChanged.Type,
    ) => $.run(JobsAction.make({ action: action.JobFilters({ patch }) }).pipe(Command.asNoop)),
    LoadMore: ($: Update<typeof component>, { key, cursor }: typeof Message.cases.LoadMore.Type) =>
      !$.model.loadingMore &&
      !$.model.problem &&
      $.model.nextCursor === cursor &&
      $.model.key === key &&
      requestOf($.props, $.model).key === key
        ? $.evolve({ loadingMore: true, moreProblem: '' })
        : $,
    Retried: ($: Update<typeof component>) => $.evolve({ revision: $.model.revision + 1 }),
    Received: (
      $: Update<typeof component>,
      { key, cursor, page, problem }: typeof Message.cases.Received.Type,
    ) => {
      if (key !== requestOf($.props, $.model).key) {
        return $;
      }
      if (cursor !== null) {
        if (!$.model.loadingMore || $.model.nextCursor !== cursor || $.model.key !== key) {
          return $;
        }
        return $.evolve({
          loadingMore: false,
          moreProblem: problem,
          ...(page
            ? {
                ...page,
                jobs: appendRows($.model.jobs, page.jobs),
                nextCursor: page.nextCursor === cursor ? null : page.nextCursor,
              }
            : {}),
        });
      }
      return $.evolve({ key, problem, loadingMore: false, moreProblem: '', ...page });
    },
    Staged: ($: Update<typeof component>, { id, stage }: typeof Message.cases.Staged.Type) => {
      if ($.model.pending) {
        return $;
      }
      const filter = filtersOf($.props).stage;
      let keeps = false;
      if (filter === 'all') {
        keeps = stage !== 'Closed';
      } else if (filter === 'flagged') {
        keeps = true;
      } else {
        keeps = stages.find((item) => item.id === filter)?.stage === stage;
      }
      const nextJobs = keeps
        ? $.model.jobs.map((job) => (job.id === id ? { ...job, stage } : job))
        : $.model.jobs.filter((job) => job.id !== id);
      const removed = !keeps && nextJobs.length < $.model.jobs.length;
      return $.evolve({
        pending: true,
        saveStatus: 'Saving…',
        jobs: nextJobs,
        total: removed ? Math.max(0, $.model.total - 1) : $.model.total,
      }).run(
        JobsAction.make({ action: action.SetStage({ id, stage }) }).pipe(
          Command.map((problem) => Message.Saved({ problem })),
        ),
      );
    },
    Saved: ($: Update<typeof component>, { problem }: typeof Message.cases.Saved.Type) =>
      $.evolve({
        pending: false,
        revision: $.model.revision + 1,
        saveStatus: problem || 'Stage saved',
      }),
  },
  subscriptions: component.subscriptions(({ model: state, props: p }) => {
    const { key, query } = requestOf(p, state);
    const cursor = state.key === key && state.loadingMore ? state.nextCursor : null;
    return [
      Subscription.make(
        'studio-jobs-clock',
        minuteClock.pipe(Stream.map((now) => Message.ClockRead({ now }))),
      ),
      Subscription.make('studio-jobs-page', [key], () => readPage(query, key, null)),
      ...(cursor === null
        ? []
        : [
            Subscription.make('studio-jobs-more', [key, cursor], () =>
              readPage(query, key, cursor),
            ),
          ]),
    ];
  }),
};
