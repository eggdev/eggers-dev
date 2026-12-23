import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/applications-screen';
import * as InfiniteScroll from '@features/studio/web/infinite-scroll';
import * as Work from '@features/studio/web/jobs';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { heading } from '@repo/design-system/ui/web/heading';
import * as List from '@repo/design-system/ui/web/list';
import { tabs } from '@repo/design-system/ui/web/tabs';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as Applications from '@repo/jobs/contract/applications';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as Query from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, filterOf, isFollowUpDue, keyOf } = ScreenModel;

const filterLabels: globalThis.Record<Query.ApplicationFilter, string> = {
  active: 'Active',
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
  archived: 'Archived',
  all: 'All',
};

type State = typeof ScreenModel.definition.model.Type;
type Msg = typeof Message.Type;

function applicationRow(
  h: Html.H<Msg>,
  application: State['applications'][number],
  state: State,
  stale: boolean,
) {
  const title = application.title || 'Untitled job';
  const due = isFollowUpDue(application, state.now);
  return h.div
    .key(application.id)
    .attr('role', 'listitem')
    .children(
      Workspace.row(h, {
        title,
        href: Studio.studioPaths.job(application.id),
        meta: h.span
          .class('flex min-w-0 flex-wrap gap-x-2 gap-y-1')
          .children(
            application.company && h.span.children(application.company),
            h.span.children(application.stage),
            application.appliedAt &&
              h.span.children(`Applied on ${application.appliedAt.slice(0, 10)}`),
            application.followUpAt &&
              h.span.children(
                due
                  ? `Follow-up due ${application.followUpAt.slice(0, 10)}`
                  : `Follow up on ${application.followUpAt.slice(0, 10)}`,
              ),
            application.notes && h.span.class('line-clamp-2').children(application.notes),
          ),
        actions:
          (due || state.saveId === application.id) &&
          h.div.class('flex flex-col items-end gap-1').children(
            due &&
              button(h, {
                variant: 'secondary',
                label: 'Clear follow-up',
                disabled: state.busy || stale,
                accessibleName: `Clear follow-up for ${title}`,
                onPress: Message.FollowedUp({ id: application.id }),
              }),
            state.saveId === application.id && Work.liveStatus(h, state.saveStatus),
          ),
      }),
    );
}

export function applicationPanel<M>(
  h: Html.H<M>,
  data: typeof Query.jobDetail.Type,
  now: number,
  busy: boolean,
  messages: {
    readonly date: (field: 'appliedAt' | 'followUpAt', value: string) => M;
    readonly via: (value: Applications.HowApplied | '') => M;
    readonly followUp: M;
    readonly checkGuide: M;
    readonly status?: string;
  },
) {
  const { job, applyGuide: guide } = data;
  const date = (field: 'appliedAt' | 'followUpAt', label: string) =>
    Work.changeField(h, label, (job[field] ?? '').slice(0, 10), { type: 'date' }, (value) =>
      value === (job[field] ?? '').slice(0, 10) ? undefined : messages.date(field, value),
    );
  const viaOptions = ['', ...Applications.howApplied].flatMap((value) => {
    const match = Applications.howApplied.find((item) => item === value);
    return match
      ? [{ value: match, label: Applications.howAppliedLabels[match] }]
      : [{ value: '', label: Applications.howAppliedLabels[''] }];
  });
  const applicationUrl = Work.safeLink(guide.externalUrl);
  const emailHref = guide.mailtoHref?.startsWith('mailto:') ? guide.mailtoHref : undefined;
  return h.section.class('flex flex-col gap-3 border-t border-line pt-5').children(
    heading(h, 2).children('Application'),
    Work.selectField(h, 'How I applied', job.appliedVia ?? '', viaOptions, (value) => {
      const appliedVia = Applications.howApplied.find((item) => item === value) ?? '';
      return appliedVia === job.appliedVia ? undefined : messages.via(appliedVia);
    }),
    date('appliedAt', 'Applied on'),
    date('followUpAt', 'Follow up on'),
    job.followUpAt && Date.parse(job.followUpAt) <= now && bodyText(h).children('Follow-up due'),
    job.followUpAt
      ? button(h, {
          variant: 'secondary',
          label: 'Mark follow-up done',
          disabled: busy,
          className: 'self-start',
          onPress: messages.date('followUpAt', ''),
        })
      : button(h, {
          variant: 'secondary',
          label: 'Follow up in a week',
          disabled: busy,
          className: 'self-start',
          onPress: messages.followUp,
        }),
    messages.status && Work.liveStatus(h, messages.status),
    Typography.h3(h).children('How to apply'),
    guide.snippet &&
      h.div.class('whitespace-pre-wrap').children(bodyText(h).children(guide.snippet)),
    guide.subjectHint && bodyText(h).children(guide.subjectHint),
    applicationUrl &&
      h.a.attr('href', applicationUrl).class(Work.linkStyle).children('Open application form'),
    emailHref &&
      h.a
        .attr('href', emailHref)
        .class(Work.linkStyle)
        .children(guide.email || 'Email your application'),
    Array.isReadonlyArrayNonEmpty(guide.artifacts) &&
      List.list(h).children(
        guide.artifacts.map((item) =>
          List.listItem(h).key(item).children(ApplyGuide.applyArtifactLabels[item]),
        ),
      ),
    guide.lastProblem && Typography.muted(h).children(guide.lastProblem),
    button(h, {
      variant: 'secondary',
      label: 'Look up application instructions',
      className: 'self-start',
      disabled: busy || !job.company.trim(),
      onPress: messages.checkGuide,
    }),
  );
}

function results(h: Html.H<Msg>, state: State, key: string) {
  const refreshing = state.key !== key;
  const problem = refreshing ? '' : state.problem;
  const ready = !refreshing && !problem;
  const stale = refreshing || Boolean(problem);
  const more =
    ready && state.nextCursor !== null ? Message.LoadMore({ key, cursor: state.nextCursor }) : null;
  return h.div.class('flex flex-col gap-2').children(
    problem &&
      emptyState(h, {
        tone: 'error',
        title: problem,
        action: button(h, {
          variant: 'secondary',
          label: 'Retry applications',
          onPress: Message.Retried(),
        }),
      }),
    state.applications.length > 0 &&
      h.div
        .attrs({
          role: 'list',
          'aria-label': 'Tracked applications',
          'aria-busy': refreshing ? 'true' : undefined,
        })
        .class(stale && 'opacity-60')
        .children(state.applications.map((item) => applicationRow(h, item, state, stale))),
    refreshing && state.applications.length === 0 && Work.listSkeleton(h),
    ready &&
      state.applications.length === 0 &&
      emptyState(h, {
        title: 'No applications match this filter',
        action: h.a
          .attr('href', Studio.studioPaths.jobs)
          .class(Work.linkStyle)
          .children('Browse jobs'),
      }),
    ready &&
      InfiniteScroll.loadMoreFooter(h, {
        loaded: state.applications.length,
        total: state.total,
        singular: 'application',
        plural: 'applications',
        hasMore: Boolean(more && !state.moreProblem),
        loading: state.loadingMore,
        token: JSON.stringify([key, state.nextCursor]),
        onLoadMore: more ?? Message.Retried(),
      }),
    more &&
      state.moreProblem &&
      emptyState(h, {
        tone: 'error',
        title: state.moreProblem,
        action: button(h, {
          variant: 'secondary',
          label: 'Retry more applications',
          onPress: more,
        }),
      }),
  );
}

export const ApplicationsScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, state) => {
      const key = keyOf(h.props, state);
      const filter = filterOf(h.props.status);
      const counts = state.key === key && !state.problem ? state.counts : null;
      return Workspace.collection(h, {
        title: 'Applications',
        back: h.a.attr('href', Studio.studioPaths.jobs).class(Work.linkStyle).children('Jobs'),
        children: tabs(h, {
          tabs: Query.applicationFilters,
          value: filter,
          variant: 'underline',
          onValueChange: (raw) => {
            const next = Query.applicationFilters.find((value) => value === raw);
            return next && next !== filter ? Message.Filtered({ filter: next }) : undefined;
          },
          view: (parts) =>
            parts.root().children(
              parts
                .list({ className: 'max-w-full overflow-x-auto' })
                .attr('aria-label', 'Application status')
                .children(
                  Query.applicationFilters.map((value) =>
                    parts
                      .trigger(value, { className: 'shrink-0 whitespace-nowrap tabular-nums' })
                      .children(
                        filterLabels[value],
                        value !== filter &&
                          counts &&
                          h.span.class('ml-1').children(String(counts[value])),
                      ),
                  ),
                ),
              parts.content(filter)?.children(results(h, state, key)),
            ),
        }),
      });
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
