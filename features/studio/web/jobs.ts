import * as Studio from '@features/studio/gate';
import * as Labels from '@features/studio/model/jobs-list';
import * as ScreenModel from '@features/studio/model/jobs-screen';
import { button } from '@repo/design-system/ui/web/button';
import { field } from '@repo/design-system/ui/web/field';
import { input } from '@repo/design-system/ui/web/input';
import { label as uiLabel } from '@repo/design-system/ui/web/label';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Applications from '@repo/jobs/contract/applications';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Sources from '@repo/jobs/contract/sources';
import * as Query from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, recommendation, requestOf, sortOptions, sortSchema, stages } = ScreenModel;

export const fieldLayout = 'flex min-w-0 flex-col gap-1.5 text-label';
export const linkStyle = 'text-accent underline underline-offset-4';

export function liveStatus<M>(h: Html.H<M>, message: string) {
  return h.div
    .attrs({ role: 'status', 'aria-live': 'polite' })
    .class('min-h-6')
    .children(message && Typography.muted(h).children(message));
}

export function listSkeleton<M>(h: Html.H<M>) {
  return h.div
    .key('list-skeleton')
    .attrs({ 'aria-hidden': 'true' })
    .class('flex flex-col gap-3')
    .children(
      skeleton(h, { height: 11 }),
      skeleton(h, { height: 11 }),
      skeleton(h, { height: 11 }),
    );
}

export function cursorControls<M>(
  h: Html.H<M>,
  history: ReadonlyArray<string>,
  next: string | null,
  move: (next: boolean) => M,
) {
  return h.nav
    .attr('aria-label', 'Pagination')
    .class('flex flex-wrap gap-2')
    .children(
      button(h, {
        variant: 'secondary',
        label: 'Previous',
        disabled: Array.isReadonlyArrayEmpty(history),
        onPress: move(false),
      }),
      button(h, { variant: 'secondary', label: 'Next', disabled: !next, onPress: move(true) }),
    );
}

export function submitButton<M>(
  h: Html.H<M>,
  label: string,
  disabled: boolean,
  variant: 'primary' | 'secondary' = 'primary',
) {
  return button(h, { variant, label, disabled, type: 'submit', className: 'self-start' });
}

export function changeField<M>(
  h: Html.H<M>,
  fieldLabel: string,
  value: string,
  attrs: { readonly type?: string; readonly maxlength?: string },
  change: (value: string) => M | undefined,
) {
  return field(h, {
    htmlFor: h.id('field', fieldLabel),
    label: fieldLabel,
    children: input(h)
      .attrs(attrs)
      .value(value)
      .on('change', (event) => change(event.value)),
  });
}

export function selectField<M>(
  h: Html.H<M>,
  fieldLabel: string,
  value: string,
  children: ReadonlyArray<{ readonly value: string; readonly label: string }>,
  change: (value: string) => M | undefined,
  disabled = false,
) {
  const id = h.id('select', fieldLabel);
  return h.div.class(fieldLayout).children(
    uiLabel(h, { htmlFor: id }).children(fieldLabel),
    nativeSelect(h, {
      value,
      children,
      onChange: change,
      disabled,
      attrs: { id, 'aria-label': fieldLabel },
    }),
  );
}

export function safeLink(value: string) {
  return /^https?:\/\//iu.test(value.trim()) ? value.trim() : undefined;
}

const stageOptions = Applications.stages.map((label) => ({ value: label, label }));

export function stagePicker<M>(
  h: Html.H<M>,
  label: string,
  stage: Applications.Stage,
  update: (stage: Applications.Stage) => M,
  disabled: boolean,
) {
  return selectField(
    h,
    label,
    stage,
    stageOptions,
    (value) => {
      const next = Applications.stages.find((candidate) => candidate === value);
      return next && next !== stage ? update(next) : undefined;
    },
    disabled,
  );
}

export function hardStops<M>(h: Html.H<M>, stops: NonNullable<Jobs.Fit['stops']>) {
  return h.div.children(
    Typography.h3(h).children('Skip · a hard stop rules this job out'),
    h.div
      .attrs({ role: 'list' })
      .class('flex flex-col gap-1 pl-5')
      .children(
        stops.map((stop) =>
          h.div
            .key(stop.kind)
            .attrs({ role: 'listitem' })
            .children(bodyText(h).children(stop.text)),
        ),
      ),
    h.a
      .attr('href', Studio.studioPaths.watching)
      .class(linkStyle)
      .children('Change your hard stops'),
  );
}

function jobAge(job: Query.JobSummary, now: number) {
  if (now === 0) {
    return '';
  }
  return (
    Labels.postedLabel(job.postedAt, now) ||
    Labels.postedLabel(job.foundAt, now).replace(
      'Posted',
      job.source === 'typed' ? 'Added' : 'Seen',
    )
  );
}

function followUpsOnPage<M>(h: Html.H<M>, page: Query.JobsPage | null, now: number) {
  const due = (page?.jobs ?? []).filter(
    (job) => job.stage !== 'Closed' && Date.parse(job.followUpAt) <= now,
  ).length;
  return due > 0
    ? h.a
        .attr('href', Studio.studioPaths.applications)
        .class(linkStyle)
        .children(due === 1 ? '1 follow-up due' : `${due} follow-ups due`)
    : undefined;
}

function rowStageSelect<M>(
  h: Html.H<M>,
  label: string,
  stage: Applications.Stage,
  update: (stage: Applications.Stage) => M,
  disabled: boolean,
) {
  return h.div.class('w-40 shrink-0').children(
    nativeSelect(h, {
      value: stage,
      children: stageOptions,
      disabled,
      attrs: { 'aria-label': label },
      onChange: (value) => {
        const next = Applications.stages.find((candidate) => candidate === value);
        return next && next !== stage ? update(next) : undefined;
      },
    }),
  );
}

function jobsPage(
  h: Html.H<typeof Message.Type>,
  page: Query.JobsPage,
  stage: string | undefined,
  stageLabel: string,
  busy: boolean,
  now: number,
) {
  const { jobs } = page;
  const listLabel = `${stageLabel} jobs, ${jobs.length}`;
  return Array.isReadonlyArrayNonEmpty(jobs)
    ? h.div
        .key('jobs-list')
        .attrs({ role: 'list', 'aria-label': listLabel })
        .children(
          jobs.map((job) => {
            const title = job.title || 'Untitled job';
            const detail = [
              job.company,
              job.place,
              job.workplace,
              job.pay,
              jobAge(job, now),
              job.foundBy && Sources.sourceLabels[job.foundBy],
            ]
              .filter(Boolean)
              .join(' · ');
            return h.div
              .key(job.id)
              .attrs({ role: 'listitem' })
              .class(
                'flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-line py-3',
              )
              .children(
                h.div
                  .class('min-w-0 flex-1')
                  .children(
                    h.a
                      .attr('href', Studio.studioPaths.job(job.id))
                      .class(linkStyle)
                      .children(title),
                    detail && Typography.muted(h).children(detail),
                    job.fit?.state === 'rated' &&
                      Typography.muted(h).children(
                        job.fit.stopCount > 0 && job.fit.recommendation === 'Skip'
                          ? 'Skip · hard stop'
                          : [job.fit.recommendation, `${job.fit.score}/10`, job.fit.grade]
                              .filter(Boolean)
                              .join(' · '),
                      ),
                    job.promptAlertCount > 0 &&
                      Typography.muted(h).children(
                        job.promptAlertCount === 1
                          ? '1 prompt-injection alert'
                          : `${job.promptAlertCount} prompt-injection alerts`,
                      ),
                    job.followUpAt &&
                      Typography.muted(h).children(
                        Date.parse(job.followUpAt) <= now
                          ? 'Follow-up due'
                          : `Follow up on ${job.followUpAt.slice(0, 10)}`,
                      ),
                  ),
                rowStageSelect(
                  h,
                  `Stage of ${title}`,
                  job.stage,
                  (next) => Message.Staged({ id: job.id, stage: next }),
                  busy,
                ),
              );
          }),
        )
    : bodyText(h).children(page.total === 0 && !stage ? 'No jobs yet' : `No jobs at ${stageLabel}`);
}

function stageTabs(
  h: Html.H<typeof Message.Type>,
  page: Query.JobsPage | null,
  stage: string,
  sort: (typeof Query.jobSorts)[number],
  open: number | undefined,
) {
  const stageCounts = page?.stageCounts;
  return h.nav
    .attr('aria-label', 'Job stages')
    .class('flex flex-wrap gap-2')
    .children(
      stages.map((item) => {
        const unscopedCount = item.id === 'flagged' ? page?.alertCount : open;
        const count = item.stage ? stageCounts?.[item.stage] : unscopedCount;
        return h.a
          .key(item.id)
          .attrs({
            href: Studio.studioPaths.jobsAt(item.id, sort),
            'aria-current': stage === item.id ? 'page' : undefined,
          })
          .class(
            'inline-flex min-h-11 min-w-32 items-center justify-between gap-2 rounded-control px-3 text-label tabular-nums hover:bg-press',
            stage === item.id ? 'bg-press text-fg' : 'text-fg-muted',
          )
          .children(
            h.span.children(item.label),
            h.span
              .class('min-w-8 text-right text-caption')
              .children(count === undefined ? '\u00A0' : String(count)),
          );
      }),
    );
}

function jobsCountText(problem: string, total: number | undefined) {
  if (problem) {
    return problem;
  }
  if (total === undefined) {
    return '';
  }
  return `${total} ${total === 1 ? 'job' : 'jobs'}`;
}

export const JobsScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, state) => {
      const { key, history } = requestOf(h.props, state);
      const page = key === state.key ? state.page : null;
      const problem = key === state.key ? state.problem : '';
      const filter = stages.find((item) => item.id === h.props.stage?.toLowerCase());
      const stage = filter?.id ?? 'all';
      const sort = Query.jobSorts.find((item) => item === h.props.order) ?? 'fit';
      const open = page
        ? Applications.stages.reduce(
            (sum, item) => sum + (item === 'Closed' ? 0 : page.stageCounts[item]),
            0,
          )
        : undefined;
      const total = page && stage === 'all' ? open : page?.total;
      return h.main.class('workspace-collection').children(
        h.header.class('workspace-header').children(Typography.h1(h).children('Jobs')),
        h.nav
          .attr('aria-label', 'Job tools')
          .class('flex flex-wrap gap-4')
          .children(
            ...[
              { label: 'Add a job', href: Studio.studioPaths.addJob },
              { label: 'Watching', href: Studio.studioPaths.watching },
              { label: 'Applications', href: Studio.studioPaths.applications },
            ].map(({ label, href }) =>
              h.a.key(href).attr('href', href).class(linkStyle).children(label),
            ),
          ),
        stageTabs(h, page, stage, sort, open),
        h.div.class('flex flex-wrap items-end gap-3').children(
          field(h, {
            htmlFor: h.id('jobs', 'search'),
            label: 'Search jobs',
            children: input(h)
              .attrs({
                type: 'search',
                placeholder: 'Company, title or place',
                autocomplete: 'off',
              })
              .value(state.q)
              .on('input', ({ value }) => Message.Searched({ q: value })),
          }),
          selectField(
            h,
            'Recommendation',
            state.pick,
            [
              { value: '', label: 'Any recommendation' },
              ...Jobs.recommendations.map((label) => ({ value: label, label })),
            ],
            (value) => {
              const picked = recommendation.literals.find((item) => item === value);
              return picked === undefined ? undefined : Message.Recommended({ value: picked });
            },
          ),
          selectField(h, 'Order of the jobs', sort, sortOptions, (value) => {
            const order = sortSchema.literals.find((item) => item === value);
            return order ? Message.Sorted({ sort: order }) : undefined;
          }),
        ),
        h.div
          .class('flex min-h-6 flex-wrap items-center gap-3')
          .children(
            liveStatus(h, jobsCountText(problem, total)),
            liveStatus(h, state.saveStatus),
            followUpsOnPage(h, page, state.now),
          ),
        h.div
          .class('workspace-paged')
          .children(
            problem &&
              button(h, { variant: 'secondary', label: 'Try again', onPress: Message.Retried() }),
            page &&
              jobsPage(
                h,
                page,
                stage === 'all' ? undefined : stage,
                filter?.label ?? 'All',
                state.pending,
                state.now,
              ),
            !page && !problem && listSkeleton(h),
            page &&
              cursorControls(h, history, page.nextCursor, (forward) =>
                Message.Navigated({ forward }),
              ),
          ),
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
