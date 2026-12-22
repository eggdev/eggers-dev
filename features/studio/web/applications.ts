import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/applications-screen';
import * as Work from '@features/studio/web/jobs';
import { button } from '@repo/design-system/ui/web/button';
import { heading } from '@repo/design-system/ui/web/heading';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Applications from '@repo/jobs/contract/applications';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as Query from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, isFollowUpDue, keyOf } = ScreenModel;

const filterLabels: globalThis.Record<Query.ApplicationFilter, string> = {
  active: 'Active',
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
  archived: 'Archived',
  all: 'All',
};

function applicationRows(
  h: Html.H<typeof Message.Type>,
  page: Query.ApplicationsPage,
  busy: boolean,
  now: number,
) {
  if (Array.isReadonlyArrayEmpty(page.applications)) {
    return bodyText(h).children('No applications match this filter.');
  }
  return h.div.attrs({ role: 'list', 'aria-label': 'Tracked applications' }).children(
    page.applications.map((application) => {
      const title = application.title || 'Untitled job';
      const due = isFollowUpDue(application, now);
      return h.div
        .key(application.id)
        .attrs({ role: 'listitem' })
        .class('flex flex-wrap items-start justify-between gap-3 border-b border-line py-4')
        .children(
          h.div
            .class('flex min-w-0 flex-1 flex-col gap-1')
            .children(
              h.a
                .attr('href', Studio.studioPaths.job(application.id))
                .class(Work.linkStyle)
                .children(title),
              Typography.muted(h).children(
                [application.company, application.stage].filter(Boolean).join(' · '),
              ),
              application.appliedAt &&
                Typography.muted(h).children(`Applied on ${application.appliedAt.slice(0, 10)}`),
              application.followUpAt &&
                Typography.muted(h).children(
                  due
                    ? `Follow-up due · ${application.followUpAt.slice(0, 10)}`
                    : `Follow up on ${application.followUpAt.slice(0, 10)}`,
                ),
              application.notes &&
                h.div.class('line-clamp-2').children(bodyText(h).children(application.notes)),
            ),
          due &&
            button(h, {
              variant: 'secondary',
              label: 'Mark done',
              disabled: busy,
              accessibleName: `Mark the follow-up of ${title} done`,
              onPress: Message.FollowedUp({ id: application.id }),
            }),
        );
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
      bodyText(h).children(
        guide.artifacts.map((item) => ApplyGuide.applyArtifactLabels[item]).join(' · '),
      ),
    guide.lastProblem && Typography.muted(h).children(guide.lastProblem),
    button(h, {
      variant: 'secondary',
      label: 'Check how to apply',
      className: 'self-start',
      disabled: busy || !job.company.trim(),
      onPress: messages.checkGuide,
    }),
  );
}

export const ApplicationsScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, state) => {
      const current = state.key === keyOf(state);
      const page = current ? state.page : null;
      const problem = current ? state.problem : '';
      const due = page?.applications.some((item) => isFollowUpDue(item, state.now));
      const showNoDue =
        page && !due && !page.nextCursor && Array.isReadonlyArrayEmpty(state.history);
      return h.main.class('workspace-collection').children(
        h.header
          .class('workspace-header')
          .children(
            h.a.attr('href', Studio.studioPaths.jobs).class(Work.linkStyle).children('Jobs'),
            Typography.h1(h).children('Applications'),
          ),
        h.div
          .attrs({ role: 'group', 'aria-label': 'Application status' })
          .class('flex flex-wrap gap-2')
          .children(
            Query.applicationFilters.map((value) =>
              button(h, {
                variant: value === state.filter ? 'secondary' : 'ghost',
                label: `${filterLabels[value]}${state.page ? ` ${state.page.counts[value]}` : ''}`,
                className: 'min-w-36 tabular-nums',
                onPress: Message.Filtered({ filter: value }),
              })
                .key(value)
                .attr('aria-pressed', value === state.filter ? 'true' : 'false'),
            ),
          ),
        Work.liveStatus(
          h,
          problem ||
            (page
              ? `${page.counts.all} ${page.counts.all === 1 ? 'application' : 'applications'} tracked`
              : ''),
        ),
        Work.liveStatus(h, state.saveStatus),
        problem &&
          button(h, { variant: 'secondary', label: 'Try again', onPress: Message.Retried() }),
        page && applicationRows(h, page, state.busy, state.now),
        !page && !problem && Work.listSkeleton(h),
        h.div
          .class('min-h-6')
          .children(
            showNoDue &&
              Typography.muted(h).children(
                'No follow-up is due. A job you move to Applied gets one a week later.',
              ),
          ),
        page &&
          Work.cursorControls(h, state.history, page.nextCursor, (forward) =>
            Message.Paged({ forward }),
          ),
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
