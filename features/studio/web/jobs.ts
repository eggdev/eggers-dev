import * as Studio from '@features/studio/gate';
import * as Labels from '@features/studio/model/jobs-list';
import * as ScreenModel from '@features/studio/model/jobs-screen';
import * as InfiniteScroll from '@features/studio/web/infinite-scroll';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { field } from '@repo/design-system/ui/web/field';
import { input } from '@repo/design-system/ui/web/input';
import { label as uiLabel } from '@repo/design-system/ui/web/label';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as Applications from '@repo/jobs/contract/applications';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Sources from '@repo/jobs/contract/sources';
import type * as Query from '@repo/jobs/types/studio-query';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, filtersOf, requestOf, sortOptions, stages } = ScreenModel;

export const fieldLayout = 'flex min-w-0 flex-col gap-1.5 text-label';
export const linkStyle =
  'inline-flex items-center text-accent-text underline underline-offset-4 pointer-coarse:min-h-11 pointer-coarse:min-w-11';

export function liveStatus<M>(h: Html.H<M>, message: string, reserve = false) {
  return h.div
    .attrs({ role: 'status', 'aria-live': 'polite' })
    .class(reserve && 'min-h-6')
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
    Typography.h3(h).children('Skip: a hard stop rules this job out'),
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

type Msg = typeof Message.Type;
type State = typeof ScreenModel.definition.model.Type;

function jobMeta(job: Query.JobSummary, now: number) {
  const fit = job.fit?.state === 'rated' ? job.fit : null;
  const fitLabel =
    fit?.stopCount && fit.recommendation === 'Skip' ? 'Skip (hard stop)' : fit?.recommendation;
  const distinctWorkplace =
    job.workplace && job.workplace.trim().toLowerCase() !== job.place.trim().toLowerCase()
      ? job.workplace
      : '';
  let followUp = '';
  if (job.followUpAt) {
    followUp =
      Date.parse(job.followUpAt) <= now
        ? 'Follow-up due'
        : `Follow up on ${job.followUpAt.slice(0, 10)}`;
  }
  return [
    job.company,
    job.place,
    distinctWorkplace,
    job.pay,
    fitLabel,
    fit && !fit.stopCount && `${fit.score}/10`,
    fit && !fit.stopCount && fit.grade,
    job.foundBy && Sources.sourceLabels[job.foundBy],
    job.promptAlertCount > 0 && 'Suspicious instructions found',
    followUp,
  ];
}

function jobRow(h: Html.H<Msg>, job: Query.JobSummary, state: State, stale: boolean) {
  const title = job.title || 'Untitled job';
  const updated = jobAge(job, state.now);
  const meta = jobMeta(job, state.now);
  return h.div
    .key(job.id)
    .attr('role', 'listitem')
    .children(
      Workspace.row(h, {
        title,
        href: Studio.studioPaths.job(job.id),
        meta: h.span
          .class('flex min-w-0 flex-wrap gap-x-2 gap-y-1')
          .children(meta.map((value, index) => value && h.span.key(String(index)).children(value))),
        ...(updated ? { updated } : {}),
        actions: h.div.class('w-36 shrink-0').children(
          nativeSelect(h, {
            value: job.stage,
            children: stageOptions,
            disabled: state.pending || stale,
            attrs: { 'aria-label': `Stage of ${title}` },
            onChange: (value) => {
              const stage = Applications.stages.find((candidate) => candidate === value);
              return stage && stage !== job.stage
                ? Message.Staged({ id: job.id, stage })
                : undefined;
            },
          }),
        ),
      }),
    );
}

function stageTabs(h: Html.H<Msg>, stage: string) {
  return h.nav
    .attr('aria-label', 'Job stages')
    .class('flex min-w-0 gap-1 overflow-x-auto')
    .children(
      stages.map((item) =>
        button(h, {
          variant: stage === item.id ? 'secondary' : 'ghost',
          label: item.label,
          className: 'shrink-0',
          onPress:
            stage === item.id ? undefined : Message.FiltersChanged({ patch: { stage: item.id } }),
        })
          .key(item.id)
          .attr('aria-pressed', stage === item.id ? 'true' : 'false'),
      ),
    );
}

function jobFilters(h: Html.H<Msg>, filters: ReturnType<typeof filtersOf>) {
  return h.div.class('@container flex min-w-0 w-full flex-col gap-2 pb-2').children(
    stageTabs(h, filters.stage),
    h.div.class('grid grid-cols-2 items-end gap-2 @md:grid-cols-3').children(
      field(h, {
        htmlFor: h.id('jobs', 'search'),
        label: 'Search jobs',
        className: 'col-span-2 @md:col-span-1',
        children: input(h)
          .attrs({ type: 'search', placeholder: 'Company, title or place', autocomplete: 'off' })
          .value(filters.q)
          .on('input', ({ value }) => Message.FiltersChanged({ patch: { q: value } })),
      }),
      selectField(
        h,
        'Recommendation',
        filters.pick,
        [
          { value: '', label: 'Any recommendation' },
          ...Jobs.recommendations.map((label) => ({ value: label, label })),
        ],
        (pick) => Message.FiltersChanged({ patch: { pick } }),
      ),
      selectField(h, 'Sort by', filters.sort, sortOptions, (order) =>
        Message.FiltersChanged({ patch: { order } }),
      ),
    ),
    h.div.class('grid grid-cols-2 items-end gap-2 @md:grid-cols-3 @xl:grid-cols-4').children(
      field(h, {
        htmlFor: h.id('jobs', 'place'),
        label: 'City',
        children: input(h)
          .attrs({ type: 'search', placeholder: 'Austin, New York, NYC…', autocomplete: 'off' })
          .value(filters.place)
          .on('input', ({ value }) => Message.FiltersChanged({ patch: { place: value } })),
      }),
      selectField(
        h,
        'Workplace',
        filters.workplace,
        [
          { value: '', label: 'Any workplace' },
          { value: 'Remote', label: 'Remote' },
          { value: 'Hybrid', label: 'Hybrid' },
          { value: 'On-site', label: 'On-site' },
          { value: 'remote-us', label: 'Remote in the US' },
        ],
        (workplace) => Message.FiltersChanged({ patch: { workplace } }),
      ),
      field(h, {
        htmlFor: h.id('jobs', 'role'),
        label: 'Role',
        children: input(h)
          .attrs({ type: 'search', placeholder: 'Backend, Platform…', autocomplete: 'off' })
          .value(filters.role)
          .on('input', ({ value }) => Message.FiltersChanged({ patch: { role: value } })),
      }),
      field(h, {
        htmlFor: h.id('jobs', 'skill'),
        label: 'Skill required',
        children: input(h)
          .attrs({ type: 'search', placeholder: 'TypeScript, Rust…', autocomplete: 'off' })
          .value(filters.skill)
          .on('input', ({ value }) => Message.FiltersChanged({ patch: { skill: value } })),
      }),
      field(h, {
        htmlFor: h.id('jobs', 'pay-min'),
        label: 'Salary min (USD/year)',
        children: input(h)
          .attrs({ type: 'number', min: '0', step: '1000', placeholder: '120,000' })
          .value(filters.payMin === undefined ? '' : String(filters.payMin))
          .on('input', ({ value }) => Message.FiltersChanged({ patch: { payMin: value } })),
      }),
      field(h, {
        htmlFor: h.id('jobs', 'pay-max'),
        label: 'Salary max (USD/year)',
        children: input(h)
          .attrs({ type: 'number', min: '0', step: '1000', placeholder: '180,000' })
          .value(filters.payMax === undefined ? '' : String(filters.payMax))
          .on('input', ({ value }) => Message.FiltersChanged({ patch: { payMax: value } })),
      }),
      selectField(
        h,
        'Fit score min',
        filters.scoreMin === undefined ? '' : String(filters.scoreMin),
        [
          { value: '', label: 'Any fit score' },
          ...globalThis.Array.from({ length: 10 }, (_, i) => ({
            value: String(i + 1),
            label: `${i + 1}+`,
          })),
        ],
        (scoreMin) => Message.FiltersChanged({ patch: { scoreMin } }),
      ),
      selectField(
        h,
        'Fit score max',
        filters.scoreMax === undefined ? '' : String(filters.scoreMax),
        [
          { value: '', label: 'Any fit score' },
          ...globalThis.Array.from({ length: 10 }, (_, i) => ({
            value: String(i + 1),
            label: `Up to ${i + 1}`,
          })),
        ],
        (scoreMax) => Message.FiltersChanged({ patch: { scoreMax } }),
      ),
    ),
  );
}

export const JobsScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, state) => {
      const { key } = requestOf(h.props, state);
      const filters = filtersOf(h.props);
      const refreshing = key !== state.key;
      const problem = refreshing ? '' : state.problem;
      const ready = !refreshing && !problem;
      const stale = refreshing || Boolean(problem);
      const more =
        ready && state.nextCursor !== null
          ? Message.LoadMore({ key, cursor: state.nextCursor })
          : null;
      return Workspace.collection(h, {
        title: 'Jobs',
        action: h.nav
          .attr('aria-label', 'Job tools')
          .class('ml-auto flex flex-wrap items-center gap-2')
          .children(
            h.a.attr('href', Studio.studioPaths.watching).class(linkStyle).children('Watching'),
            h.a
              .attr('href', Studio.studioPaths.applications)
              .class(linkStyle)
              .children('Applications'),
            button(h, {
              element: h.a.attr('href', Studio.studioPaths.addJob),
              variant: 'primary',
              label: 'Add job',
            }),
          ),
        filters: jobFilters(h, filters),
        children: [
          problem &&
            emptyState(h, {
              tone: 'error',
              title: problem,
              action: button(h, {
                variant: 'secondary',
                label: 'Retry jobs',
                onPress: Message.Retried(),
              }),
            }),
          state.jobs.length > 0 &&
            h.div
              .key('jobs-list')
              .attrs({
                role: 'list',
                'aria-label': 'Jobs',
                'aria-busy': refreshing ? 'true' : undefined,
              })
              .class(stale && 'opacity-60')
              .children(state.jobs.map((job) => jobRow(h, job, state, stale))),
          refreshing && state.jobs.length === 0 && listSkeleton(h),
          ready &&
            state.jobs.length === 0 &&
            emptyState(h, {
              title: 'No jobs match these filters',
              action: h.a
                .attr('href', Studio.studioPaths.watching)
                .class(linkStyle)
                .children('Watch a company'),
            }).key('jobs-empty'),
          ready &&
            InfiniteScroll.loadMoreFooter(h, {
              loaded: state.jobs.length,
              total: state.total,
              singular: 'job',
              plural: 'jobs',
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
              action: button(h, { variant: 'secondary', label: 'Retry more jobs', onPress: more }),
            }),
          liveStatus(h, state.saveStatus),
        ],
      });
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
