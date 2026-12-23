import * as Studio from '@features/studio/gate';
import * as Expand from '@features/studio/model/companies-expand';
import * as ScreenModel from '@features/studio/model/companies-screen';
import * as Work from '@features/studio/web/jobs';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { icon } from '@repo/design-system/ui/web/icon';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { switchControl } from '@repo/design-system/ui/web/switch';
import * as Table from '@repo/design-system/ui/web/table';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import type * as Search from '@repo/jobs/contract/board-search';
import * as Boards from '@repo/jobs/contract/boards';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import { isSoftwareRole } from '@repo/jobs/contract/software-roles';
import type * as Query from '@repo/jobs/types/studio-query';
import type { View } from 'effect/ui';
import type { Html } from 'effect/ui/html';
import { ChevronRight, ExternalLink } from 'lucide';

const { Message } = ScreenModel;
type Msg = typeof Message.Type;
type State = typeof ScreenModel.definition.model.Type;

export function openingLink<M>(h: Html.H<M>, title: string, url: string, jobId?: string) {
  const href = jobId ? Studio.studioPaths.job(jobId) : Work.safeLink(url);
  return href
    ? h.a
        .attr('href', href)
        .class(`${Work.linkStyle} flex items-center gap-2`)
        .children(
          title,
          icon(h, { icon: jobId ? ChevronRight : ExternalLink, size: 14, className: 'shrink-0' }),
        )
    : title;
}

export function filterDisclosure<M>(
  h: Html.H<M>,
  key: string,
  active: number,
  clear: M,
  content: View.Content<M>,
) {
  return collapsible(h, {
    key,
    view: ({ root, trigger, content: panel, open }) =>
      root().children(
        h.div.class('flex flex-wrap items-center gap-2').children(
          trigger(
            button(h, {
              variant: 'secondary',
              size: 'sm',
              label: !open && active ? `Filters (${active})` : 'Filters',
            }),
          ),
          active > 0 &&
            button(h, { variant: 'ghost', size: 'sm', label: 'Clear filters', onPress: clear }),
        ),
        panel().class('pt-2').children(content),
      ),
  });
}

export function tableHeadings<M>(
  h: Html.H<M>,
  names: ReadonlyArray<string | { readonly label: string; readonly className?: string }>,
) {
  return Table.tableHeader(h).children(
    Table.tableRow(h).children(
      names.map((item) => {
        const label = typeof item === 'string' ? item : item.label;
        const className = typeof item === 'string' ? undefined : item.className;
        return Table.tableHead(h, { className }).key(label).attr('scope', 'col').children(label);
      }),
    ),
  );
}

function sortableHeader(
  h: Html.H<Msg>,
  label: string,
  column: 'name' | 'size',
  sort: Expand.BrowseFilters['sort'],
  dir: Expand.BrowseFilters['dir'],
) {
  const className = column === 'name' ? 'w-48 @sm:w-44' : '@max-sm:hidden w-24';
  let ariaSort: 'ascending' | 'descending' | undefined;
  if (sort === column) {
    ariaSort = dir === 'asc' ? 'ascending' : 'descending';
  }
  return Table.tableHead(h, { className })
    .key(label)
    .attrs({ scope: 'col', 'aria-sort': ariaSort })
    .children(
      button(h, {
        variant: 'ghost',
        size: 'sm',
        label,
        onPress: Message.HeaderSorted({ column }),
      }),
    );
}

function nestedJobsTable(
  h: Html.H<Msg>,
  company: Query.CompanySummary,
  entry: Expand.BoardEntry | undefined,
  state: State,
) {
  if (!entry || entry.status === 'loading') {
    return skeleton(h, { height: 20 }).key('nested-jobs-skeleton');
  }
  if (entry.status === 'failed') {
    return Alert.alert(h, { variant: 'destructive', description: entry.problem });
  }
  const boardUrl = company.board?.url ?? '';
  const board = Boards.boardOf(boardUrl);
  const boardId = board ? `${board.provider}:${board.name}` : company.id;
  const rows = state.expandedSoftwareOnly
    ? entry.openings.filter((item) => isSoftwareRole(item.title, item.department ?? ''))
    : entry.openings;
  if (rows.length === 0) {
    return emptyState(h, { title: 'No openings match these filters.' });
  }
  const more = state.nestedMore.includes(company.id);
  return h.div.class('flex flex-col items-start gap-2').children(
    Table.table(h, { label: `${company.name} jobs`, fixed: true }).children(
      tableHeadings(h, [
        { label: 'Title', className: 'w-48' },
        { label: 'Place', className: 'w-32' },
        { label: 'Workplace', className: 'w-24' },
        { label: 'Pay', className: 'w-28' },
        { label: 'Actions', className: 'w-36' },
      ]),
      Table.tableBody(h).children(
        (more ? rows : rows.slice(0, 10)).map((opening) => {
          const trackKey = Expand.openingKey({ boardId, id: opening.id });
          const trackedId = state.tracked[trackKey];
          return Table.tableRow(h)
            .key(opening.id)
            .children(
              Table.tableCell(h).children(openingLink(h, opening.title, opening.url, trackedId)),
              Table.tableCell(h).children(opening.place),
              Table.tableCell(h).children(opening.workplace ?? ''),
              Table.tableCell(h).children(opening.pay ?? ''),
              Table.tableCell(h).children(
                trackedId
                  ? h.span.children('In Jobs')
                  : button(h, {
                      variant: 'secondary',
                      label: 'Add to Jobs',
                      accessibleName: `Add to Jobs, ${opening.title}`,
                      disabled: state.pending,
                      onPress: Message.TrackRequested({
                        opening: {
                          boardId,
                          boardUrl,
                          companyName: company.name,
                          id: opening.id,
                          title: opening.title,
                          department: opening.department ?? '',
                          place: opening.place,
                          workplace: opening.workplace ?? '',
                          postedAt: opening.postedAt ?? '',
                          pay: opening.pay ?? '',
                          url: opening.url,
                          isSoftware: isSoftwareRole(opening.title, opening.department ?? ''),
                          checkedAt: '',
                        },
                      }),
                    }),
                state.statusTarget === trackKey && Work.liveStatus(h, state.status),
              ),
            );
        }),
      ),
    ),
    rows.length > 10 &&
      button(h, {
        variant: 'secondary',
        size: 'sm',
        label: more ? 'Show fewer' : 'Show more',
        accessibleName: more
          ? `Show fewer openings for ${company.name}`
          : `Show more openings for ${company.name}`,
        onPress: Message.NestedToggled({ companyId: company.id }),
      }).attr('aria-expanded', more ? 'true' : 'false'),
  );
}

const unmatchedPreviewCap = 10;

function sampleOpeningLines(
  h: Html.H<Msg>,
  samples: Search.BoardCompanySearchResult['matches'][number]['sampleOpenings'],
) {
  return samples.map((sample) =>
    h.div
      .key(sample.id)
      .class('flex flex-wrap gap-x-3')
      .children(
        Typography.muted(h).children(sample.title),
        sample.place && Typography.muted(h).children(sample.place),
        sample.pay && Typography.muted(h).children(sample.pay),
      ),
  );
}

function previewMatchRows(
  h: Html.H<Msg>,
  matches: ReadonlyArray<Search.BoardCompanySearchResult['matches'][number]>,
  knownNames: State['knownNames'],
) {
  return matches.slice(0, unmatchedPreviewCap).map((match) => {
    const name = knownNames[match.boardUrl] || match.boardId;
    return Table.tableRow(h)
      .key(`match-${match.boardId}`)
      .children(
        Table.tableCell(h, { colSpan: 6 }).children(
          h.div
            .class('flex flex-col gap-1')
            .children(
              h.div.class('font-medium').children(bodyText(h).children(name)),
              sampleOpeningLines(h, match.sampleOpenings),
            ),
        ),
      );
  });
}

function companyMatchRow(
  h: Html.H<Msg>,
  company: Query.CompanySummary,
  match: Search.BoardCompanySearchResult['matches'][number],
) {
  return Table.tableRow(h)
    .key(`${company.id}-match`)
    .children(
      Table.tableCell(h, { colSpan: 6 }).children(
        h.div.class('flex flex-col gap-1').children(sampleOpeningLines(h, match.sampleOpenings)),
      ),
    );
}

function expandedJobsRow(
  h: Html.H<Msg>,
  company: Query.CompanySummary,
  boardUrl: string,
  state: State,
) {
  return Table.tableRow(h)
    .key(`${company.id}-jobs`)
    .children(
      Table.tableCell(h, { colSpan: 6 }).children(
        h.div.class('flex flex-col gap-2 py-2').children(
          switchControl(h, {
            key: `sw-${company.id}`,
            label: 'Software only',
            checked: state.expandedSoftwareOnly,
            onCheckedChange: (checked) =>
              Message.Toggled({ field: 'expandedSoftwareOnly', checked }),
          }),
          nestedJobsTable(h, company, state.boards[boardUrl], state),
        ),
      ),
    );
}

function companyActions(h: Html.H<Msg>, company: Query.CompanySummary, state: State) {
  const boardUrl = company.board?.url ?? '';
  const watchLabel = company.watch ? 'Stop watching' : 'Watch company';
  const expanded = state.expanded.includes(company.id);
  const expandLabel = expanded ? 'Collapse openings' : 'Expand openings';
  return Table.tableCell(h).children(
    h.div.class('flex flex-wrap gap-1 @max-sm:flex-col').children(
      company.board &&
        button(h, {
          variant: 'ghost',
          size: 'sm',
          label: expandLabel,
          accessibleName: `${expandLabel} for ${company.name}`,
          onPress: Message.Expanded({
            companyId: company.id,
            boardUrl,
            provider: company.board.provider,
          }),
        }).attr('aria-expanded', expanded ? 'true' : 'false'),
      (company.watch || Boards.boardOf(boardUrl)) &&
        button(h, {
          variant: 'secondary',
          size: 'sm',
          label: watchLabel,
          accessibleName: `${watchLabel} ${company.name}`,
          disabled: state.pending,
          onPress: Message.WatchChanged({
            id: company.id,
            name: company.name,
            boardUrl,
            watchId: company.watch?.id ?? '',
          }),
        }),
      state.statusTarget === company.id && Work.liveStatus(h, state.status),
    ),
  );
}

function companyRow(
  h: Html.H<Msg>,
  company: Query.CompanySummary,
  state: State,
  match: Search.BoardCompanySearchResult['matches'][number] | undefined,
) {
  const row = Table.tableRow(h)
    .key(company.id)
    .children(
      Table.tableCell(h).children(
        h.a
          .attr('href', Studio.studioPaths.company(company.id))
          .class(`${Work.linkStyle} flex min-h-11 items-center gap-2`)
          .children(
            h.span
              .class('min-w-0')
              .children(
                h.span.class('block').children(company.name),
                company.domain &&
                  h.span
                    .class('block break-all')
                    .children(Typography.muted(h).children(company.domain)),
              ),
            icon(h, { icon: ChevronRight, size: 16, className: 'shrink-0' }),
          ),
      ),
      Table.tableCell(h, { className: '@max-sm:hidden' }).children(company.metadata?.sector || ''),
      Table.tableCell(h, { className: '@max-sm:hidden' }).children(
        Metadata.sizeBandShortLabels[company.metadata?.sizeBand ?? 'unknown'],
      ),
      Table.tableCell(h, { className: '@max-sm:hidden' }).children(
        String(company.summary?.totalOpenings ?? ''),
      ),
      Table.tableCell(h, { className: '@max-sm:hidden' }).children(String(company.jobCount)),
      companyActions(h, company, state),
    );
  const inlineMatch = match ? [companyMatchRow(h, company, match)] : [];
  return state.expanded.includes(company.id)
    ? [row, ...inlineMatch, expandedJobsRow(h, company, company.board?.url ?? '', state)]
    : [row, ...inlineMatch];
}

export function directoryTable(
  h: Html.H<Msg>,
  page: typeof Query.companiesPage.Type,
  state: State,
  filters: Expand.BrowseFilters,
  matches: Search.BoardCompanySearchResult | null,
) {
  const { sort, dir } = filters;
  const matchesByUrl = new Map((matches?.matches ?? []).map((match) => [match.boardUrl, match]));
  const renderedUrls = new Set(page.companies.map((company) => company.board?.url ?? ''));
  const unmatched = (matches?.matches ?? []).filter((match) => !renderedUrls.has(match.boardUrl));
  return h.div
    .key('directory-table')
    .class('@container')
    .children(
      Table.table(h, { label: 'Company directory', fixed: true }).children(
        Table.tableHeader(h).children(
          Table.tableRow(h).children(
            sortableHeader(h, 'Company', 'name', sort, dir),
            Table.tableHead(h, { className: '@max-sm:hidden w-32' })
              .attr('scope', 'col')
              .children('Sector'),
            sortableHeader(h, 'Size', 'size', sort, dir),
            Table.tableHead(h, { className: '@max-sm:hidden w-24' })
              .attr('scope', 'col')
              .children('Openings'),
            Table.tableHead(h, { className: '@max-sm:hidden w-28' })
              .attr('scope', 'col')
              .children('Tracked jobs'),
            Table.tableHead(h, { className: 'w-40 @sm:w-44' })
              .attr('scope', 'col')
              .children('Actions'),
          ),
        ),
        Table.tableBody(h).children(
          page.companies.flatMap((company) =>
            companyRow(h, company, state, matchesByUrl.get(company.board?.url ?? '')),
          ),
          unmatched.length > 0 && previewMatchRows(h, unmatched, state.knownNames),
        ),
      ),
    );
}
