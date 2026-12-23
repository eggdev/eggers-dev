import * as Work from '@features/studio/model/jobs-screen';
import type { Update } from '@repo/application/ui/update';
import * as Applications from '@repo/jobs/contract/applications';
import * as Query from '@repo/jobs/types/studio-query';
import * as JobsHttp from '@repo/jobs/ui/http';
import { Effect, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

const statusFilter = Schema.Literals(Query.applicationFilters);
class MarkFollowUp extends Command.Service<MarkFollowUp>()('StudioJobs/MarkFollowUp', {
  args: { id: Schema.String },
  success: Schema.String,
}) {
  static readonly layer = this.toLayer(
    Work.withSyncClient(({ id }) =>
      Work.runStudioCommand(Applications.editApplication, { id, followUpAt: '' }),
    ),
  );
}

export const Message = UiSchema.TaggedEnum({
  Filtered: { filter: statusFilter },
  LoadMore: { key: Schema.String, cursor: Schema.String },
  Retried: {},
  Received: {
    key: Schema.String,
    cursor: Schema.NullOr(Schema.String),
    page: Schema.NullOr(Query.applicationsPage),
    problem: Schema.String,
  },
  FollowedUp: { id: Schema.String },
  Saved: { problem: Schema.String },
  ClockRead: { now: Schema.Number },
});

const model = Schema.Struct({
  applications: Query.applicationsPage.fields.applications,
  nextCursor: Schema.NullOr(Schema.String),
  total: Schema.Int,
  counts: Schema.NullOr(Query.applicationsPage.fields.counts),
  loadingMore: Schema.Boolean,
  key: Schema.String,
  problem: Schema.String,
  moreProblem: Schema.String,
  revision: Schema.Int,
  busy: Schema.Boolean,
  saveId: Schema.String,
  saveStatus: Schema.String,
  now: Schema.Number,
});

export function isFollowUpDue(job: Pick<Query.JobSummary, 'stage' | 'followUpAt'>, now: number) {
  return job.stage !== 'Closed' && job.followUpAt !== '' && Date.parse(job.followUpAt) <= now;
}

const props = Schema.Struct({
  status: Schema.optionalKey(Schema.String),
  pulseVersion: Schema.Int,
});

export function filterOf(status: string | undefined) {
  return Query.applicationFilters.find((value) => value === status) ?? 'active';
}

export function keyOf(p: typeof props.Type, state: typeof model.Type) {
  return JSON.stringify([filterOf(p.status), p.pulseVersion, state.revision]);
}

export const definition = { name: 'ApplicationsScreen', props, model, message: Message };
const component = Component.define(definition);

function readPage(status: Query.ApplicationFilter, key: string, cursor: string | null) {
  return Stream.fromEffect(
    JobsHttp.queryApplications({
      status,
      limit: Work.pageSize,
      cursor: cursor ?? undefined,
      sort: 'followUp',
    }).pipe(
      Effect.match({
        onSuccess: (page) => Message.Received({ key, cursor, page, problem: '' }),
        onFailure: () =>
          Message.Received({
            key,
            cursor,
            page: null,
            problem: 'Could not read applications.',
          }),
      }),
    ),
  );
}

export const logic = {
  init: component.init((): typeof model.Type => ({
    applications: [],
    nextCursor: null,
    total: 0,
    counts: null,
    loadingMore: false,
    key: '',
    problem: '',
    moreProblem: '',
    revision: 0,
    busy: false,
    saveId: '',
    saveStatus: '',
    now: 0,
  })),
  update: {
    ClockRead: ($: Update<typeof component>, { now }: typeof Message.cases.ClockRead.Type) =>
      $.evolve({ now }),
    Filtered: ($: Update<typeof component>, { filter }: typeof Message.cases.Filtered.Type) =>
      $.run(Work.filterApplications(filter)),
    LoadMore: ($: Update<typeof component>, { key, cursor }: typeof Message.cases.LoadMore.Type) =>
      !$.model.loadingMore &&
      !$.model.problem &&
      $.model.nextCursor === cursor &&
      $.model.key === key &&
      keyOf($.props, $.model) === key
        ? $.evolve({ loadingMore: true, moreProblem: '' })
        : $,
    Retried: ($: Update<typeof component>) => $.evolve({ revision: $.model.revision + 1 }),
    Received: (
      $: Update<typeof component>,
      { key, cursor, page, problem }: typeof Message.cases.Received.Type,
    ) => {
      if (key !== keyOf($.props, $.model)) {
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
                applications: Work.appendRows($.model.applications, page.applications),
                nextCursor: page.nextCursor === cursor ? null : page.nextCursor,
              }
            : {}),
        });
      }
      return $.evolve({ key, problem, loadingMore: false, moreProblem: '', ...page });
    },
    FollowedUp: ($: Update<typeof component>, { id }: typeof Message.cases.FollowedUp.Type) =>
      $.model.busy
        ? $
        : $.evolve({ busy: true, saveId: id, saveStatus: 'Saving…' }).run(
            MarkFollowUp.make({ id }).pipe(Command.map((problem) => Message.Saved({ problem }))),
          ),
    Saved: ($: Update<typeof component>, { problem }: typeof Message.cases.Saved.Type) =>
      $.evolve({
        busy: false,
        revision: $.model.revision + 1,
        saveStatus: problem || 'Follow-up cleared',
      }),
  },
  subscriptions: component.subscriptions(({ model: state, props: p }) => {
    const key = keyOf(p, state);
    const status = filterOf(p.status);
    const cursor = state.key === key && state.loadingMore ? state.nextCursor : null;
    return [
      Subscription.make(
        'studio-applications-clock',
        Work.minuteClock.pipe(Stream.map((now) => Message.ClockRead({ now }))),
      ),
      Subscription.make('studio-applications-page', [key], () => readPage(status, key, null)),
      ...(cursor === null
        ? []
        : [
            Subscription.make('studio-applications-more', [key, cursor], () =>
              readPage(status, key, cursor),
            ),
          ]),
    ];
  }),
};

export const layers = [MarkFollowUp.layer, Work.actionLayer];
