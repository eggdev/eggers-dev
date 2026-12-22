import * as Studio from '@features/studio/gate';
import * as JobList from '@features/studio/model/jobs-list';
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
export const cursors = Schema.Array(Schema.String);
export const stageSchema = Schema.Literals(Applications.stages);
export const minuteClock = Stream.fromEffectSchedule(
  Clock.currentTimeMillis,
  Schedule.spaced('1 minute'),
);

export function moveCursor(history: ReadonlyArray<string>, next: string | null, forward: boolean) {
  if (!forward) {
    return history.slice(0, -1);
  }
  return next ? [...history, next] : history;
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

const action = UiSchema.TaggedEnum({
  Navigate: { href: Schema.String },
  SetStage: { id: Schema.String, stage: stageSchema },
});

class JobsAction extends Command.Service<JobsAction>()('StudioJobs/Action', {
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

export const sortSchema = Schema.Literals(Query.jobSorts);
export const recommendation = Schema.Literals(['', ...Jobs.recommendations]);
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
  history: ReadonlyArray<string>,
): Query.JobsQuery {
  const filter = stages.find((item) => item.id === stage?.toLowerCase());
  return {
    limit: pageSize,
    cursor: history.at(-1),
    q: q.trim(),
    stage: filter?.stage,
    excludeClosed: isOpenFilter(filter?.id) ? true : undefined,
    recommendation: pick || undefined,
    hasAlerts: filter?.id === 'flagged' ? true : undefined,
    sort: Query.jobSorts.find((sort) => sort === order) ?? 'fit',
  };
}

export const Message = UiSchema.TaggedEnum({
  Searched: { q: Schema.String },
  Recommended: { value: recommendation },
  Sorted: { sort: sortSchema },
  Navigated: { forward: Schema.Boolean },
  Retried: {},
  Received: { key: Schema.String, page: Schema.NullOr(Query.jobsPage), problem: Schema.String },
  Staged: { id: Schema.String, stage: stageSchema },
  Saved: { problem: Schema.String },
  ClockRead: { now: Schema.Number },
});

const props = Schema.Struct({
  stage: Schema.optionalKey(Schema.String),
  order: Schema.optionalKey(Schema.String),
  pulseVersion: Schema.Int,
});

const model = Schema.Struct({
  q: Schema.String,
  pick: recommendation,
  history: cursors,
  scope: Schema.String,
  key: Schema.String,
  page: Schema.NullOr(Query.jobsPage),
  problem: Schema.String,
  revision: Schema.Int,
  pending: Schema.Boolean,
  saveStatus: Schema.String,
  now: Schema.Number,
});

function scopeOf(p: typeof props.Type) {
  return JSON.stringify([p.stage ?? '', p.order ?? '']);
}

export function requestOf(p: typeof props.Type, state: typeof model.Type) {
  const scope = scopeOf(p);
  const history = state.scope === scope ? state.history : [];
  const query = jobQueryOf(p.stage, p.order, state.q, state.pick, history);
  return { history, query, key: JSON.stringify(query), scope };
}

export const definition = { name: 'JobsScreen', props, model, message: Message };
const component = Component.define(definition);
export const layers = JobsAction.layer;
export const logic = {
  init: component.init(({ props: p }) => ({
    q: '',
    pick: '',
    history: [],
    scope: scopeOf(p),
    key: '',
    page: null,
    problem: '',
    revision: 0,
    pending: false,
    saveStatus: '',
    now: 0,
  })),
  update: {
    ClockRead: ($: Update<typeof component>, { now }: typeof Message.cases.ClockRead.Type) =>
      $.evolve({ now }),
    Searched: ($: Update<typeof component>, { q }: typeof Message.cases.Searched.Type) =>
      $.evolve({ q, history: [], scope: scopeOf($.props) }),
    Recommended: ($: Update<typeof component>, { value }: typeof Message.cases.Recommended.Type) =>
      $.evolve({ pick: value, history: [], scope: scopeOf($.props) }),
    Sorted: ($: Update<typeof component>, { sort }: typeof Message.cases.Sorted.Type) =>
      $.run(navigate(Studio.studioPaths.jobsAt($.props.stage ?? 'all', sort))),
    Navigated: ($: Update<typeof component>, { forward }: typeof Message.cases.Navigated.Type) => {
      const { history, key, scope } = requestOf($.props, $.model);
      return key === $.model.key
        ? $.evolve({
            history: moveCursor(history, $.model.page?.nextCursor ?? null, forward),
            scope,
          })
        : $;
    },
    Retried: ($: Update<typeof component>) =>
      $.evolve({ revision: $.model.revision + 1, problem: '' }),
    Received: (
      $: Update<typeof component>,
      { key, page, problem }: typeof Message.cases.Received.Type,
    ) => (key === requestOf($.props, $.model).key ? $.evolve({ key, page, problem }) : $),
    Staged: ($: Update<typeof component>, { id, stage }: typeof Message.cases.Staged.Type) =>
      $.model.pending
        ? $
        : $.evolve({ pending: true, saveStatus: 'Saving…' }).run(
            JobsAction.make({ action: action.SetStage({ id, stage }) }).pipe(
              Command.map((problem) => Message.Saved({ problem })),
            ),
          ),
    Saved: ($: Update<typeof component>, { problem }: typeof Message.cases.Saved.Type) =>
      $.evolve({
        pending: false,
        revision: $.model.revision + 1,
        saveStatus: problem || 'All changes saved',
        history: [],
      }),
  },
  subscriptions: component.subscriptions(({ model: state, props: p }) => {
    const { key, query } = requestOf(p, state);
    return [
      Subscription.make(
        'studio-jobs-clock',
        minuteClock.pipe(Stream.map((now) => Message.ClockRead({ now }))),
      ),
      Subscription.make('studio-jobs-page', [key, p.pulseVersion, state.revision], () =>
        Stream.fromEffect(
          (query.q ? Effect.sleep('200 millis') : Effect.void).pipe(
            Effect.andThen(JobsHttp.queryJobs(query)),
            Effect.match({
              onSuccess: (page) => Message.Received({ key, page, problem: '' }),
              onFailure: () =>
                Message.Received({ key, page: null, problem: 'Could not read jobs.' }),
            }),
          ),
        ),
      ),
    ];
  }),
};
