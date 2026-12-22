import * as Work from '@features/studio/model/jobs-screen';
import type { Update } from '@repo/application/ui/update';
import * as Applications from '@repo/jobs/contract/applications';
import * as Query from '@repo/jobs/types/studio-query';
import * as JobsHttp from '@repo/jobs/ui/http';
import { Effect, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

const filter = Schema.Literals(Query.applicationFilters);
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
  Filtered: { filter },
  Paged: { forward: Schema.Boolean },
  Retried: {},
  Received: {
    key: Schema.String,
    page: Schema.NullOr(Query.applicationsPage),
    problem: Schema.String,
  },
  FollowedUp: { id: Schema.String },
  Saved: { problem: Schema.String },
  ClockRead: { now: Schema.Number },
});

const model = Schema.Struct({
  filter,
  history: Work.cursors,
  key: Schema.String,
  page: Schema.NullOr(Query.applicationsPage),
  problem: Schema.String,
  revision: Schema.Int,
  busy: Schema.Boolean,
  saveStatus: Schema.String,
  now: Schema.Number,
});

export function isFollowUpDue(job: Pick<Query.JobSummary, 'stage' | 'followUpAt'>, now: number) {
  return job.stage !== 'Closed' && job.followUpAt !== '' && Date.parse(job.followUpAt) <= now;
}

export function keyOf(state: typeof model.Type) {
  return JSON.stringify([state.filter, state.history.at(-1)]);
}

export const definition = {
  name: 'ApplicationsScreen',
  props: Schema.Struct({ pulseVersion: Schema.Int }),
  model,
  message: Message,
};
const component = Component.define(definition);

export const logic = {
  init: component.init(() => ({
    filter: 'active',
    history: [],
    key: '',
    page: null,
    problem: '',
    revision: 0,
    busy: false,
    saveStatus: '',
    now: 0,
  })),
  update: {
    ClockRead: ($: Update<typeof component>, { now }: typeof Message.cases.ClockRead.Type) =>
      $.evolve({ now }),
    Filtered: ($: Update<typeof component>, next: typeof Message.cases.Filtered.Type) =>
      $.evolve({ filter: next.filter, history: [] }),
    Paged: ($: Update<typeof component>, { forward }: typeof Message.cases.Paged.Type) =>
      $.evolve({
        history: Work.moveCursor($.model.history, $.model.page?.nextCursor ?? null, forward),
      }),
    Retried: ($: Update<typeof component>) =>
      $.evolve({ revision: $.model.revision + 1, problem: '' }),
    Received: (
      $: Update<typeof component>,
      { key, page, problem }: typeof Message.cases.Received.Type,
    ) => (key === keyOf($.model) ? $.evolve({ key, page, problem }) : $),
    FollowedUp: ($: Update<typeof component>, { id }: typeof Message.cases.FollowedUp.Type) =>
      $.model.busy
        ? $
        : $.evolve({ busy: true, saveStatus: 'Saving…' }).run(
            MarkFollowUp.make({ id }).pipe(Command.map((problem) => Message.Saved({ problem }))),
          ),
    Saved: ($: Update<typeof component>, { problem }: typeof Message.cases.Saved.Type) =>
      $.evolve({
        busy: false,
        revision: $.model.revision + 1,
        saveStatus: problem || 'All changes saved',
      }),
  },
  subscriptions: component.subscriptions(({ model: state, props }) => {
    const key = keyOf(state);
    return [
      Subscription.make(
        'studio-applications-clock',
        Work.minuteClock.pipe(Stream.map((now) => Message.ClockRead({ now }))),
      ),
      Subscription.make('studio-applications-page', [key, props.pulseVersion, state.revision], () =>
        Stream.fromEffect(
          JobsHttp.queryApplications({
            status: state.filter,
            limit: Work.pageSize,
            cursor: state.history.at(-1),
            sort: 'followUp',
          }).pipe(
            Effect.match({
              onSuccess: (page) => Message.Received({ key, page, problem: '' }),
              onFailure: () =>
                Message.Received({ key, page: null, problem: 'Could not read applications.' }),
            }),
          ),
        ),
      ),
    ];
  }),
};

export const layers = MarkFollowUp.layer;
