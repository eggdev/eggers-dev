import * as Studio from '@features/studio/gate';
import * as Openings from '@features/studio/model/company-openings-table.model';
import * as Screen from '@features/studio/model/company-screen';
import * as Parts from '@features/studio/web/companies-parts';
import * as Infinite from '@features/studio/web/infinite-scroll';
import * as Work from '@features/studio/web/jobs';
import * as SelectField from '@features/studio/web/select-field';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { field } from '@repo/design-system/ui/web/field';
import { heading as designHeading } from '@repo/design-system/ui/web/heading';
import { icon } from '@repo/design-system/ui/web/icon';
import { input } from '@repo/design-system/ui/web/input';
import * as Table from '@repo/design-system/ui/web/table';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as Guide from '@repo/jobs/contract/apply-guide';
import * as Boards from '@repo/jobs/contract/boards';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import type * as Query from '@repo/jobs/types/studio-query';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { ChevronLeft, RefreshCw } from 'lucide';

const { Message, action } = Screen;
type Msg = typeof Message.Type;
type Detail = typeof Query.companyDetail.Type;
type State = typeof Screen.definition.model.Type;
const heading = (h: Html.H<Msg>, title: string) => designHeading(h, 2).children(title);

function companyMetadata(h: Html.H<Msg>, company: Query.CompanySummary) {
  const { metadata } = company;
  const employeeCount = metadata?.employees ?? 0;
  return h.div
    .class('flex flex-col gap-1')
    .children(
      metadata &&
        h.div
          .class('flex flex-wrap gap-x-3')
          .children(
            [metadata.sector, Metadata.sizeBandLabels[metadata.sizeBand], metadata.headquarters]
              .filter(Boolean)
              .map((value) => h.span.key(value).children(value)),
          ),
      employeeCount > 0 &&
        Typography.muted(h).children(
          `${employeeCount.toLocaleString('en-US')} employees${metadata?.year ? ` in ${metadata.year}` : ''}`,
        ),
      (company.board || company.summary) &&
        h.div
          .class('min-h-6')
          .children(
            company.summary &&
              Typography.muted(h).children(
                h.span.children(`${company.summary.totalOpenings} openings`),
                h.span.class('ms-3').children(`${company.summary.sweOpenings} software roles`),
              ),
          ),
    );
}

function providerJobsLabel(provider: string) {
  const known = Object.entries(Boards.providerNames).find(([key]) => key === provider)?.[1];
  const label =
    known ?? (provider ? `${provider[0]?.toUpperCase() ?? ''}${provider.slice(1)}` : 'Board');
  return `${label} jobs`;
}

function organization(h: Html.H<Msg>, company: Query.CompanySummary, state: State) {
  const board = Work.safeLink(company.board?.url ?? '');
  const careers = Work.safeLink(company.careers);
  const companyBoard = Screen.boardUrlOf(company);
  const canWatch = Boolean(company.watch || companyBoard);
  return h.section.class('flex flex-col gap-3 border-b border-line pb-4').children(
    h.div
      .class('flex items-baseline justify-between gap-2')
      .children(
        heading(h, 'Organization'),
        company.watched && Typography.muted(h).children('Watching in Studio'),
      ),
    h.div.class('flex flex-wrap gap-4').children(
      company.domain &&
        h.a
          .attr('href', Work.safeLink(`https://${company.domain}`))
          .class(Work.linkStyle)
          .children(company.domain),
      careers && careers !== board && Parts.openingLink(h, 'Careers', careers),
      board && Parts.openingLink(h, providerJobsLabel(company.board?.provider ?? ''), board),
      canWatch &&
        button(h, {
          variant: 'secondary',
          label: company.watched ? 'Stop watching' : 'Watch company',
          disabled: state.pending,
          className: 'min-w-32',
          onPress: Message.Acted({
            action: action.Watch({
              id: company.id,
              name: company.name,
              boardUrl: companyBoard,
              watchId: company.watch?.id ?? '',
            }),
          }),
        }),
    ),
    (canWatch || state.statusTarget === 'Watch') &&
      Work.liveStatus(h, state.statusTarget === 'Watch' ? state.status : '', true),
    companyMetadata(h, company),
  );
}

function openingRows(
  h: Html.H<Msg>,
  rows: ReadonlyArray<Openings.CompanyOpeningRow>,
  companyName: string,
  boardUrl: string,
  state: State,
) {
  return Table.table(h, { label: 'Company openings', fixed: true })
    .key('opening-rows')
    .children(
      Parts.tableHeadings(h, [
        { label: 'Title', className: 'w-48' },
        { label: 'Place', className: 'w-32' },
        { label: 'Department', className: 'w-32' },
        { label: 'Workplace', className: 'w-24' },
        { label: 'Listed', className: 'w-28' },
        { label: 'Pay', className: 'w-28' },
        { label: 'Actions', className: 'w-36' },
      ]),
      Table.tableBody(h).children(
        rows.map((item) =>
          Table.tableRow(h)
            .key(item.id)
            .children(
              Table.tableCell(h).children(
                Parts.openingLink(h, item.title, item.url, item.studioJobId),
              ),
              Table.tableCell(h).children(item.place),
              Table.tableCell(h).children(item.department),
              Table.tableCell(h).children(item.workplace),
              Table.tableCell(h).children(item.postedAt ? item.postedAt.slice(0, 10) : 'Unknown'),
              Table.tableCell(h).children(item.pay),
              Table.tableCell(h).children(
                item.studioJobId
                  ? h.span.children('In Jobs')
                  : button(h, {
                      variant: 'secondary',
                      label: 'Add to Jobs',
                      accessibleName: `Add to Jobs, ${item.title}`,
                      disabled: state.pending,
                      onPress: Message.Acted({
                        action: action.Track({
                          boardUrl,
                          openingId: item.id,
                          company: companyName,
                          title: item.title,
                          place: item.place,
                          url: item.url,
                          matchByName: item.matchByName,
                        }),
                      }),
                    }),
                state.statusTarget === item.id && Work.liveStatus(h, state.status),
              ),
            ),
        ),
      ),
    );
}

function openingFilters(
  h: Html.H<Msg>,
  rows: ReadonlyArray<Openings.CompanyOpeningRow>,
  filters: Openings.OpeningFilters,
) {
  const options = (name: 'department' | 'workplace', label: string) => {
    const choices = Openings.openingChoices(rows, name);
    const value = filters[name];
    if (value && !choices.some((item) => item.value === value)) {
      choices.unshift({ value, label: value });
    }
    return SelectField.selectField(
      h,
      label,
      value,
      [{ value: '', label: 'Any' }, ...choices],
      (next) => Message.Filtered({ field: name, value: next }),
    );
  };
  return h.div
    .key('opening-filters')
    .class('flex flex-wrap items-end gap-3')
    .children(
      field(h, {
        htmlFor: h.id('company', 'keyword'),
        label: 'Search openings',
        children: input(h)
          .attr('type', 'search')
          .value(filters.keyword)
          .on('input', ({ value }) => Message.Filtered({ field: 'keyword', value })),
      }),
      Parts.filterDisclosure(
        h,
        'opening-filters',
        Openings.activeOpeningFilters(filters),
        Message.Reset(),
        h.div.class('flex flex-wrap items-end gap-3').children(
          options('department', 'Department'),
          options('workplace', 'Workplace'),
          SelectField.selectField(
            h,
            'Sort openings',
            filters.order,
            Openings.openingOrders,
            (value) => {
              const order = Openings.openingOrders.find((item) => item.value === value)?.value;
              return order ? Message.Sorted({ order }) : undefined;
            },
          ),
          SelectField.selectField(h, 'Listed', filters.listed, Openings.listedPeriods, (value) => {
            const listed = Openings.listedPeriods.find((item) => item.value === value)?.value;
            return listed === undefined ? undefined : Message.Listed({ listed });
          }),
        ),
      ),
    );
}

function openingRowsSource(
  detail: Detail,
  board: State['live'],
  url: string,
): ReadonlyArray<Openings.CompanyOpeningRow> {
  const parsedBoard = url ? Boards.boardOf(url) : undefined;
  if (board && parsedBoard) {
    return Openings.savedOpeningRows(
      detail.company.name,
      parsedBoard,
      board.openings,
      detail.jobs.map((job) => ({ ...job, postingKey: '' })),
    );
  }
  if (board) {
    return board.openings.map((opening) => ({
      ...opening,
      pay: opening.pay ?? '',
      matchByName: false,
    }));
  }
  return detail.jobs
    .filter((job) => job.listed)
    .map((job) => ({ ...job, studioJobId: job.id, matchByName: false }));
}

function liveOpenings(
  h: Html.H<Msg>,
  detail: Detail,
  state: State,
  companyId: string,
  filters: Openings.OpeningFilters,
) {
  const url = Screen.boardUrlOf(detail.company);
  const ready = Screen.boardReadKey(companyId, url, state.boardRevision) === state.boardKey;
  const pending = Boolean(url && !ready);
  const failed = ready && state.boardFailed;
  const loadingInitial = Boolean(pending && !state.live);
  const source = loadingInitial ? [] : openingRowsSource(detail, state.live, url);
  if (!url && source.length === 0) {
    return null;
  }
  const rows = Openings.matchingOpenings(source, filters, state.now);
  const key = Screen.visibilityKey(companyId, filters);
  const visible = state.visibilityKey === key ? state.visibleOpenings : Openings.openingsPageSize;
  const body = loadingInitial
    ? [Work.listSkeleton(h)]
    : [
        source.length > 0 && openingFilters(h, source, filters),
        rows.length > 0 && openingRows(h, rows.slice(0, visible), detail.company.name, url, state),
        !pending &&
          !failed &&
          rows.length === 0 &&
          emptyState(h, {
            title: source.length
              ? 'No openings match these filters.'
              : 'The employer currently lists no openings.',
          }),
        Infinite.loadMoreFooter(h, {
          loaded: Math.min(visible, rows.length),
          total: rows.length,
          singular: 'opening',
          plural: 'openings',
          hasMore: visible < rows.length,
          loading: false,
          token: JSON.stringify([key, visible]),
          onLoadMore: Message.LoadMoreOpenings(),
        }),
      ];
  return h.section
    .attr('aria-label', 'Current openings')
    .class('flex min-h-96 flex-col gap-3')
    .children(
      h.div.class('flex flex-wrap items-center justify-between gap-2').children(
        heading(h, 'Current openings'),
        url &&
          button(h, {
            variant: 'secondary',
            icon: RefreshCw,
            label: failed ? 'Retry openings' : 'Refresh openings',
            loading: pending,
            onPress: Message.Refreshed(),
          }),
      ),
      failed &&
        Alert.alert(h, {
          variant: 'destructive',
          description: 'The job board is unavailable. Try again or visit the employer’s jobs page.',
        }),
      ...body,
    );
}

function applyGuide(h: Html.H<Msg>, detail: Detail, state: State) {
  const { company, companyApplyGuide: guide } = detail;
  const form = Work.safeLink(guide?.externalUrl ?? '');
  const careersUrl = Work.safeLink(company.careers) ?? Work.safeLink(company.board?.url ?? '');
  const check = careersUrl
    ? button(h, {
        variant: 'secondary',
        label: 'Check how to apply',
        disabled: state.pending,
        className: 'self-start',
        onPress: Message.Acted({ action: action.Guide({ company: company.name, careersUrl }) }),
      })
    : undefined;
  if (!guide && !check) {
    return null;
  }
  return h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
    heading(h, 'How to apply'),
    guide?.snippet &&
      h.div.class('whitespace-pre-wrap').children(bodyText(h).children(guide.snippet)),
    guide?.email &&
      h.a
        .attr('href', `mailto:${encodeURIComponent(guide.email)}`)
        .class(Work.linkStyle)
        .children(guide.email),
    form && Parts.openingLink(h, 'Open application form', form),
    guide &&
      guide.artifacts.length > 0 &&
      h.div
        .class('flex flex-wrap gap-x-3')
        .children(
          guide.artifacts.map((item) =>
            bodyText(h).key(item).children(Guide.applyArtifactLabels[item]),
          ),
        ),
    guide?.lastProblem &&
      Alert.alert(h, { variant: 'destructive', description: guide.lastProblem }),
    guide ? check : emptyState(h, { title: 'No application guidance on file', action: check }),
    state.statusTarget === 'Guide' && Work.liveStatus(h, state.status),
  );
}

function companyContacts(h: Html.H<Msg>, { contacts }: Detail) {
  if (contacts.length === 0) {
    return null;
  }
  return h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
    heading(h, 'Company contacts'),
    h.div.attr('role', 'list').children(
      contacts.map((contact) =>
        h.div
          .key(contact.id)
          .attr('role', 'listitem')
          .class('border-b border-line py-3')
          .children(
            h.div.class('font-semibold').children(bodyText(h).children(contact.name)),
            contact.email &&
              h.a
                .attr('href', `mailto:${encodeURIComponent(contact.email)}`)
                .class(Work.linkStyle)
                .children(contact.email),
            contact.notes &&
              h.div.class('whitespace-pre-wrap').children(bodyText(h).children(contact.notes)),
          ),
      ),
    ),
  );
}

function trackedJobs(h: Html.H<Msg>, detail: Detail, state: State, key: string) {
  if (detail.jobs.length === 0 && !state.problem) {
    return null;
  }
  return h.section
    .attr('aria-label', 'Tracked jobs')
    .class('flex flex-col gap-3 border-t border-line pt-4')
    .children(
      heading(h, 'Tracked jobs'),
      h.div.attr('role', 'list').children(
        detail.jobs.map((job) =>
          h.div
            .key(job.id)
            .attr('role', 'listitem')
            .children(
              Workspace.row(h, {
                href: Studio.studioPaths.job(job.id),
                title: job.title || 'Untitled job',
                meta: h.span
                  .class('inline-flex flex-wrap gap-x-3')
                  .children(job.stage, job.place && h.span.children(job.place)),
              }),
            ),
        ),
      ),
      state.problem &&
        emptyState(h, {
          title: state.problem,
          tone: 'error',
          action: button(h, {
            variant: 'secondary',
            label: 'Try again',
            onPress: Message.LoadMoreJobs(),
          }),
        }),
      Infinite.loadMoreFooter(h, {
        loaded: detail.jobs.length,
        total: detail.total,
        singular: 'tracked job',
        plural: 'tracked jobs',
        hasMore: Boolean(detail.nextCursor && !state.problem && state.key === key),
        loading: state.jobsLoad?.key === key,
        token: JSON.stringify([key, detail.nextCursor]),
        onLoadMore: Message.LoadMoreJobs(),
      }),
    );
}

export const CompanyScreen = Html.component(Screen.definition)
  .make({
    ...Screen.logic,
    view: (h, state) => {
      const { companyId, pulseVersion } = h.props;
      const key = Screen.companyKey(companyId, pulseVersion, state.revision);
      const current = state.owner === companyId;
      const detail = current ? state.detail : null;
      const problem = current && state.key === key ? state.problem : '';
      let children = problem
        ? emptyState(h, {
            title: problem,
            tone: 'error',
            action: button(h, {
              variant: 'secondary',
              label: 'Try again',
              onPress: Message.Retried(),
            }),
          })
        : Work.listSkeleton(h);
      if (detail) {
        // The first board response determines the height of the openings table.
        // Keep the sections below it in place through retries and refreshes.
        const showDetails = state.boardKey !== '' || !Screen.boardUrlOf(detail.company);
        children = h.div
          .key(companyId)
          .class('flex flex-col gap-5')
          .children(
            organization(h, detail.company, state),
            liveOpenings(h, detail, state, companyId, Screen.openingFiltersOf(h.props)),
            showDetails && trackedJobs(h, detail, state, key),
            showDetails && applyGuide(h, detail, state),
            showDetails && companyContacts(h, detail),
          );
      }
      return Workspace.collection(h, {
        title: detail?.company.name || 'Company',
        back: h.a
          .attr('href', Studio.studioPaths.companies)
          .class(`${Work.linkStyle} inline-flex items-center gap-1`)
          .children(icon(h, { icon: ChevronLeft, size: 16 }), 'Companies'),
        children,
      });
    },
  })
  .pipe(Component.provide(Screen.layers));
