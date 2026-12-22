import * as Studio from '@features/studio/gate';
import * as Expand from '@features/studio/model/companies-expand';
import * as Filters from '@features/studio/model/companies-filters';
import * as ScreenModel from '@features/studio/model/companies-screen';
import * as Parts from '@features/studio/web/companies-parts';
import * as Work from '@features/studio/web/jobs';
import { button } from '@repo/design-system/ui/web/button';
import { field } from '@repo/design-system/ui/web/field';
import { input } from '@repo/design-system/ui/web/input';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import type * as Search from '@repo/jobs/contract/board-search';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import * as Query from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message } = ScreenModel;
type Msg = typeof Message.Type;
const { tableCell } = Parts;

function openingsTable<M>(
  h: Html.H<M>,
  label: string,
  openings: ReadonlyArray<Search.IndexedOpening>,
  track: (opening: Search.IndexedOpening) => M,
  tracked: Readonly<globalThis.Record<string, string>>,
  pending: boolean,
) {
  return h.div.class('overflow-x-auto').children(
    h.table
      .attr('aria-label', label)
      .class('w-full border-collapse text-label')
      .children(
        h.thead.children(
          h.tr.children(
            ['Title', 'Company', 'Place', 'Workplace', 'Posted', 'Pay', 'Actions'].map((heading) =>
              h.th.key(heading).attr('scope', 'col').class(tableCell).children(heading),
            ),
          ),
        ),
        h.tbody.children(
          openings.map((opening) => {
            const key = ScreenModel.openingKey(opening);
            const id = tracked[key];
            const href = id ? Studio.studioPaths.job(id) : Work.safeLink(opening.url);
            return h.tr.key(key).children(
              h.td
                .class(tableCell)
                .children(
                  href
                    ? h.a.attr('href', href).class(Work.linkStyle).children(opening.title)
                    : opening.title,
                ),
              h.td.class(tableCell).children(opening.companyName),
              h.td.class(tableCell).children(opening.place),
              h.td.class(tableCell).children(opening.workplace),
              h.td.class(tableCell).children(opening.postedAt.slice(0, 10)),
              h.td.class(tableCell).children(opening.pay),
              h.td.class(tableCell).children(
                id
                  ? 'Found'
                  : button(h, {
                      variant: 'secondary',
                      label: 'Add to Jobs',
                      accessibleName: `Add to Jobs, ${opening.title} at ${opening.companyName}`,
                      disabled: pending,
                      onPress: track(opening),
                    }),
              ),
            );
          }),
        ),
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
  name: 'companyQuery' | 'sector' | 'keywords' | 'place',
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
  return Work.selectField(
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

export function resultRange(
  total: number,
  offset: number,
  count: number,
  singular: string,
  plural: string,
) {
  const unit = total === 1 ? `1 ${singular}` : `${total.toLocaleString('en-US')} ${plural}`;
  return count > 0 && total > count ? `${offset + 1}–${offset + count} of ${unit}` : unit;
}

function openingPagination<M>(
  h: Html.H<M>,
  page: Search.BoardOpeningSearchResult,
  move: (page: number) => M,
) {
  return h.nav
    .attr('aria-label', 'Openings pagination')
    .class('flex flex-wrap gap-2')
    .children(
      button(h, {
        variant: 'secondary',
        label: 'Previous',
        disabled: page.page <= 0,
        onPress: move(page.page - 1),
      }),
      button(h, {
        variant: 'secondary',
        label: 'Next',
        disabled: (page.page + 1) * page.pageSize >= page.total,
        onPress: move(page.page + 1),
      }),
    );
}

type State = typeof ScreenModel.definition.model.Type;

function openingFilters(h: Html.H<Msg>, state: State) {
  return h.div.class('flex flex-wrap items-end gap-3').children(
    searchText(h, 'keywords', 'Search available jobs', state.keywords),
    searchText(h, 'place', 'Place', state.place),
    Work.selectField(h, 'Workplace', state.workplace, Filters.workplaceFilterOptions, (value) =>
      Message.OpeningFiltered({ field: 'workplace', value }),
    ),
    Work.selectField(h, 'Posted', state.posted, Filters.postedFilterOptions, (value) =>
      Message.OpeningFiltered({ field: 'posted', value }),
    ),
    Work.selectField(h, 'Sort openings', state.openingSort, Filters.openingSortOptions, (value) =>
      Message.OpeningFiltered({ field: 'openingSort', value }),
    ),
    switchControl(h, {
      key: 'softwareOnly',
      label: 'Software roles only',
      checked: state.softwareOnly,
      onCheckedChange: (checked) => Message.Toggled({ field: 'softwareOnly', checked }),
    }),
    switchControl(h, {
      key: 'hasPay',
      label: 'Has pay listed',
      checked: state.hasPay,
      onCheckedChange: (checked) => Message.Toggled({ field: 'hasPay', checked }),
    }),
  );
}

function directoryFilters(h: Html.H<Msg>, state: State) {
  return h.div.class('flex flex-wrap items-end gap-3').children(
    searchText(h, 'companyQuery', 'Search companies', state.companyQuery),
    yesNo(h, 'watched', 'Watched', state.watched),
    searchText(h, 'sector', 'Sector', state.sector),
    Work.selectField(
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
    Work.selectField(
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

function indexStatus(h: Html.H<Msg>, index: State['index'], pending: boolean) {
  const count = index?.indexedBoards ?? 0;
  const checked = count ? `${count.toLocaleString('en-US')} indexed job boards` : '';
  return h.div.class('flex min-h-11 flex-wrap items-center gap-3').children(
    checked && !index?.running && Typography.muted(h).children(checked),
    button(h, {
      variant: 'secondary',
      label: 'Index job boards',
      loading: index?.running === true,
      loadingLabel: 'Indexing job boards…',
      disabled: pending || index?.running === true,
      onPress: Message.IndexRequested(),
    }),
  );
}

function results(
  h: Html.H<Msg>,
  problem: string,
  directory: typeof Query.companiesPage.Type | null,
  openings: Search.BoardOpeningSearchResult | null,
  state: State,
  matches: Search.BoardCompanySearchResult | null,
) {
  const { pending, history, tracked } = state;
  const pageCount = directory ? Math.max(1, Math.ceil(directory.total / 25)) : 1;
  return h.div.class('flex flex-col gap-3').children(
    problem && button(h, { variant: 'secondary', label: 'Try again', onPress: Message.Retried() }),
    !problem && !directory && !openings && Work.listSkeleton(h),
    directory &&
      (Array.isReadonlyArrayNonEmpty(directory.companies) ||
      (matches && Array.isReadonlyArrayNonEmpty(matches.matches))
        ? Parts.directoryTable(h, directory, state, matches)
        : bodyText(h).children('No matching companies. Try another name or website.')),
    directory &&
      h.div.class('flex flex-wrap items-center justify-between gap-2').children(
        Typography.muted(h).children(`Page ${history.length + 1} of ${pageCount}`),
        Work.cursorControls(h, history, directory.nextCursor, (forward) =>
          Message.ChangedPage({ forward }),
        ),
      ),
    openings &&
      (Array.isReadonlyArrayNonEmpty(openings.openings)
        ? openingsTable(
            h,
            'Available jobs',
            openings.openings,
            (opening) => Message.TrackRequested({ opening }),
            tracked,
            pending,
          )
        : bodyText(h).children('No openings match these filters.')),
    openings && openingPagination(h, openings, (page) => Message.ChangedOpeningPage({ page })),
  );
}

function viewSnapshotOf(state: State, jobs: boolean) {
  const directoryIsCurrent = !jobs && state.directoryKey === ScreenModel.directoryKeyOf(state);
  const openingsAreCurrent = jobs && state.openingsKey === ScreenModel.openingsKeyOf(state);
  const directory = directoryIsCurrent ? state.directory : null;
  const openings = openingsAreCurrent ? state.openings : null;
  const matches =
    !jobs &&
    Expand.companyMatchesActive(state) &&
    state.matchesKey === ScreenModel.openingsKeyOf(state)
      ? state.matches
      : null;
  const problem =
    (directoryIsCurrent && state.directoryProblem) ||
    (openingsAreCurrent && state.openingsProblem) ||
    '';
  let count = '';
  if (directory) {
    count = resultRange(
      directory.total,
      state.history.length * 25,
      directory.companies.length,
      'company',
      'companies',
    );
  } else if (openings) {
    count = resultRange(
      openings.total,
      openings.page * openings.pageSize,
      openings.openings.length,
      'available job',
      'available jobs',
    );
  }
  return { directory, openings, matches, problem, count };
}

function discoveryNav(h: Html.H<Msg>, jobs: boolean) {
  return h.nav
    .attr('aria-label', 'Discovery view')
    .class('flex flex-wrap gap-4')
    .children(
      h.a
        .attrs({ href: Studio.studioPaths.companies, 'aria-current': jobs ? undefined : 'page' })
        .class(Work.linkStyle)
        .children('Companies'),
      h.a
        .attrs({
          href: Studio.studioPaths.availableJobs,
          'aria-current': jobs ? 'page' : undefined,
        })
        .class(Work.linkStyle)
        .children('Available jobs'),
    );
}

export const CompaniesScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, state) => {
      const jobs = h.props.view === 'jobs';
      const { directory, openings, matches, problem, count } = viewSnapshotOf(state, jobs);
      return h.main.class('workspace-collection').children(
        h.header.class('workspace-header').children(Typography.h1(h).children('Companies')),
        discoveryNav(h, jobs),
        indexStatus(h, state.index, state.pending),
        !jobs &&
          h.nav
            .attr('aria-label', 'Company views')
            .class('flex flex-wrap gap-2')
            .children(
              button(h, {
                variant: state.watched === '' ? 'secondary' : 'ghost',
                size: 'sm',
                label: 'All',
                onPress: Message.Filtered({ field: 'watched', value: '' }),
              }),
              button(h, {
                variant: state.watched === 'yes' ? 'secondary' : 'ghost',
                size: 'sm',
                label: 'Watching',
                onPress: Message.Filtered({ field: 'watched', value: 'yes' }),
              }),
            ),
        jobs ? openingFilters(h, state) : directoryFilters(h, state),
        h.div.class('flex flex-wrap items-center justify-between gap-2').children(
          Work.liveStatus(h, problem || count),
          button(h, {
            variant: 'secondary',
            label: 'Clear filters',
            onPress: Message.Reset({ view: jobs ? 'jobs' : 'companies' }),
          }),
        ),
        Work.liveStatus(h, state.status),
        results(h, problem, directory, openings, state, matches),
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
