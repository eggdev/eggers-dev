import * as Expand from '@features/studio/model/companies-expand';
import * as Filters from '@features/studio/model/companies-filters';
import * as ScreenModel from '@features/studio/model/companies-screen';
import * as Parts from '@features/studio/web/companies-parts';
import * as Infinite from '@features/studio/web/infinite-scroll';
import * as Work from '@features/studio/web/jobs';
import * as SelectField from '@features/studio/web/select-field';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { field } from '@repo/design-system/ui/web/field';
import { input } from '@repo/design-system/ui/web/input';
import { switchControl } from '@repo/design-system/ui/web/switch';
import * as Table from '@repo/design-system/ui/web/table';
import { tabs } from '@repo/design-system/ui/web/tabs';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import type * as Search from '@repo/jobs/contract/board-search';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import * as Query from '@repo/jobs/types/studio-query';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message } = ScreenModel;
type Msg = typeof Message.Type;
type State = typeof ScreenModel.definition.model.Type;

function openingsTable(
  h: Html.H<Msg>,
  openings: ReadonlyArray<Search.IndexedOpening>,
  state: State,
) {
  return Table.table(h, { label: 'Available jobs', fixed: true })
    .key('openings-table')
    .children(
      Parts.tableHeadings(h, [
        { label: 'Title', className: 'w-48' },
        { label: 'Company', className: 'w-32' },
        { label: 'Place', className: 'w-32' },
        { label: 'Workplace', className: 'w-24' },
        { label: 'Posted', className: 'w-28' },
        { label: 'Pay', className: 'w-28' },
        { label: 'Actions', className: 'w-36' },
      ]),
      Table.tableBody(h).children(
        openings.map((opening) => {
          const key = Expand.openingKey(opening);
          const id = state.tracked[key];
          return Table.tableRow(h)
            .key(key)
            .children(
              Table.tableCell(h).children(Parts.openingLink(h, opening.title, opening.url, id)),
              Table.tableCell(h).children(opening.companyName),
              Table.tableCell(h).children(opening.place),
              Table.tableCell(h).children(opening.workplace),
              Table.tableCell(h).children(opening.postedAt.slice(0, 10)),
              Table.tableCell(h).children(opening.pay),
              Table.tableCell(h).children(
                id
                  ? h.span.children('In Jobs')
                  : button(h, {
                      variant: 'secondary',
                      label: 'Add to Jobs',
                      accessibleName: `Add to Jobs, ${opening.title} at ${opening.companyName}`,
                      disabled: state.pending,
                      onPress: Message.TrackRequested({ opening }),
                    }),
                state.statusTarget === key && Work.liveStatus(h, state.status),
              ),
            );
        }),
      ),
    );
}

const companySortLabels = {
  name: 'Company name',
  openings: 'Most openings',
  jobs: 'Most tracked jobs',
  fit: 'Best fit',
  recent: 'Recent activity',
  size: 'Company size',
} satisfies globalThis.Record<(typeof Query.companySorts)[number], string>;

function searchText(
  h: Html.H<Msg>,
  name: 'q' | 'sector' | 'keywords' | 'place',
  label: string,
  value: string,
) {
  return field(h, {
    htmlFor: h.id('search', name),
    label,
    children: input(h)
      .attr('type', 'search')
      .value(value)
      .on('input', ({ value: next }) => Message.Typed({ field: name, value: next })),
  });
}

function yesNo(h: Html.H<Msg>, name: 'watched' | 'hasOpenings', label: string, current: string) {
  return SelectField.selectField(
    h,
    label,
    current,
    [
      { value: '', label: 'Any' },
      { value: 'yes', label: 'Yes' },
      { value: 'no', label: 'No' },
    ],
    (value) =>
      value === 'yes' || value === 'no' || value === ''
        ? Message.Filtered({ field: name, value })
        : undefined,
  );
}

function openingFilters(h: Html.H<Msg>, state: Expand.BrowseFilters) {
  return h.div.class('flex flex-wrap items-end gap-3').children(
    searchText(h, 'place', 'Place', state.place),
    SelectField.selectField(
      h,
      'Workplace',
      state.workplace,
      Filters.workplaceFilterOptions,
      (value) => Message.OpeningFiltered({ field: 'workplace', value }),
    ),
    SelectField.selectField(h, 'Posted', state.posted, Filters.postedFilterOptions, (value) =>
      Message.OpeningFiltered({ field: 'posted', value }),
    ),
    SelectField.selectField(
      h,
      'Sort openings',
      state.openingSort,
      Filters.openingSortOptions,
      (value) => Message.OpeningFiltered({ field: 'openingSort', value }),
    ),
    switchControl(h, {
      key: 'softwareOnly',
      label: 'Software roles only',
      checked: Boolean(state.softwareOnly),
      onCheckedChange: (checked) => Message.Toggled({ field: 'softwareOnly', checked }),
    }),
    switchControl(h, {
      key: 'hasPay',
      label: 'Has pay listed',
      checked: Boolean(state.hasPay),
      onCheckedChange: (checked) => Message.Toggled({ field: 'hasPay', checked }),
    }),
  );
}

function directoryFilters(h: Html.H<Msg>, state: Expand.BrowseFilters) {
  return h.div.class('flex flex-wrap items-end gap-3').children(
    yesNo(h, 'watched', 'Watched', state.watched),
    searchText(h, 'sector', 'Sector', state.sector),
    SelectField.selectField(
      h,
      'Company size',
      state.size,
      [
        { value: '', label: 'All sizes' },
        ...Metadata.sizeBands.map((value) => ({ value, label: Metadata.sizeBandLabels[value] })),
      ],
      (value) => {
        const size = Metadata.sizeBands.find((item) => item === value);
        return Message.Sized({ size: size ?? '' });
      },
    ),
    yesNo(h, 'hasOpenings', 'Has openings', state.hasOpenings),
    SelectField.selectField(
      h,
      'Sort companies',
      state.sort,
      Query.companySorts.map((value) => ({ value, label: companySortLabels[value] })),
      (value) => {
        const sort = Query.companySorts.find((item) => item === value);
        return sort ? Message.Sorted({ sort }) : undefined;
      },
    ),
  );
}

function indexStatus(h: Html.H<Msg>, state: State) {
  const { index, pending } = state;
  const count = index?.indexedBoards ?? 0;
  const checked = count ? `${count.toLocaleString('en-US')} indexed job boards` : '';
  return h.div.class('flex min-h-11 flex-wrap items-center gap-3').children(
    button(h, {
      variant: 'secondary',
      label: 'Index job boards',
      loading: index?.running === true,
      disabled: pending || index?.running === true,
      onPress: Message.IndexRequested(),
    }),
    checked && !index?.running && Typography.muted(h).children(checked),
    state.statusTarget === 'index' && Work.liveStatus(h, state.status),
  );
}

function pagination(
  h: Html.H<Msg>,
  {
    page,
    problem,
    loaded,
    token,
    loading,
    jobs,
  }: {
    page: { total: number; nextCursor?: string | null | undefined } | null;
    problem: string;
    loaded: number;
    token: string;
    loading: boolean;
    jobs: boolean;
  },
) {
  const loadMore = jobs ? Message.LoadMoreAvailableJobs() : Message.LoadMoreCompanies();
  if (problem) {
    return emptyState(h, {
      tone: 'error',
      title: problem,
      action: button(h, {
        variant: 'secondary',
        label: 'Try again',
        onPress: page ? loadMore : Message.Retried(),
      }),
    });
  }
  if (!page) {
    return Work.listSkeleton(h);
  }
  return Infinite.loadMoreFooter(h, {
    loaded,
    total: page.total,
    singular: jobs ? 'available job' : 'company',
    plural: jobs ? 'available jobs' : 'companies',
    hasMore: Boolean(page.nextCursor),
    loading,
    token: JSON.stringify([token, page.nextCursor]),
    onLoadMore: loadMore,
  });
}

function directoryResults(
  h: Html.H<Msg>,
  state: State,
  filters: Expand.BrowseFilters,
  token: string,
  pulseVersion: number,
) {
  const current = state.directoryKey === token;
  const page = current ? state.directory : null;
  const loaded = page?.companies.length ?? 0;
  const matchesActive = Expand.companyMatchesActive(filters);
  const matchesReady =
    !matchesActive ||
    state.matchesKey === ScreenModel.matchKeyOf(filters, pulseVersion, state.revision);
  const matches = matchesActive && matchesReady ? state.matches : null;
  const waitingForMatches = Boolean(page && loaded === 0 && !matchesReady);
  return h.div.class('flex flex-col gap-2').children(
    page &&
      !waitingForMatches &&
      (loaded || matches?.matches.length
        ? Parts.directoryTable(h, page, state, filters, matches)
        : emptyState(h, {
            title: 'No matching companies',
            description: 'Try another name or change the filters.',
          })),
    pagination(h, {
      page: waitingForMatches ? null : page,
      problem: current ? state.directoryProblem : '',
      loaded,
      token,
      loading: state.directoryLoad?.key === token,
      jobs: false,
    }),
  );
}

function availableResults(h: Html.H<Msg>, state: State, token: string) {
  const current = state.openingsKey === token;
  const page = current ? state.openings : null;
  const loaded = page?.openings.length ?? 0;
  return h.div.class('flex flex-col gap-2').children(
    page &&
      (loaded
        ? openingsTable(h, page.openings, state)
        : emptyState(h, { title: 'No openings match these filters.' })),
    pagination(h, {
      page,
      problem: current ? state.openingsProblem : '',
      loaded,
      token,
      loading: state.openingsLoad?.key === token,
      jobs: true,
    }),
  );
}

export const CompaniesScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, state) => {
      const filters = Expand.browseFilters(h.props);
      const jobs = filters.view === 'jobs';
      const token = Expand.currentReadKey(filters, h.props.pulseVersion, state.revision, jobs);
      return Workspace.collection(h, {
        title: 'Companies',
        action: indexStatus(h, state),
        children: tabs(h, {
          variant: 'underline',
          tabs: ['companies', 'jobs'],
          value: filters.view,
          onValueChange: (view) =>
            view === 'companies' || view === 'jobs' ? Message.ViewSelected({ view }) : undefined,
          view: (parts) =>
            parts.root().children(
              parts
                .list({ label: 'Discovery view' })
                .children(
                  parts.trigger('companies').children('Companies'),
                  parts.trigger('jobs').children('Available jobs'),
                ),
              parts
                .content(filters.view)
                ?.class('flex flex-col gap-3 pt-3')
                .children(
                  h.div
                    .class('flex flex-wrap items-end gap-2')
                    .children(
                      jobs
                        ? searchText(h, 'keywords', 'Search available jobs', filters.keywords)
                        : searchText(h, 'q', 'Search companies', filters.q),
                      Parts.filterDisclosure(
                        h,
                        filters.view,
                        Expand.filterCount(filters),
                        Message.Reset({ view: filters.view }),
                        jobs ? openingFilters(h, filters) : directoryFilters(h, filters),
                      ),
                    ),
                  jobs
                    ? availableResults(h, state, token)
                    : directoryResults(h, state, filters, token, h.props.pulseVersion),
                ),
            ),
        }),
      });
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
