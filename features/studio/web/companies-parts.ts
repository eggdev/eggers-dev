import * as Studio from '@features/studio/gate';
import type * as Expand from '@features/studio/model/companies-expand';
import * as ScreenModel from '@features/studio/model/companies-screen';
import * as Work from '@features/studio/web/jobs';
import { button } from '@repo/design-system/ui/web/button';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import type * as Search from '@repo/jobs/contract/board-search';
import * as Boards from '@repo/jobs/contract/boards';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import { isSoftwareRole } from '@repo/jobs/contract/software-roles';
import type * as Query from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import type { Html } from 'effect/ui/html';

const { Message } = ScreenModel;
type Msg = typeof Message.Type;
type State = typeof ScreenModel.definition.model.Type;

export const tableCell = 'border-b border-line px-3 py-2 text-start align-top';

function sortableHeader(
  h: Html.H<Msg>,
  label: string,
  column: 'name' | 'size',
  sort: State['sort'],
  dir: State['dir'],
) {
  let ariaSort: 'ascending' | 'descending' | undefined;
  if (sort === column) {
    ariaSort = dir === 'asc' ? 'ascending' : 'descending';
  }
  return h.th
    .key(label)
    .attrs({ scope: 'col', 'aria-sort': ariaSort })
    .class(tableCell)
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
    return Work.listSkeleton(h);
  }
  if (entry.status === 'failed') {
    return bodyText(h).children(entry.problem);
  }
  const boardUrl = company.board?.url ?? '';
  const board = Boards.boardOf(boardUrl);
  const boardId = board ? `${board.provider}:${board.name}` : company.id;
  const rows = state.expandedSoftwareOnly
    ? entry.openings.filter((item) => isSoftwareRole(item.title, item.department ?? ''))
    : entry.openings;
  if (Array.isReadonlyArrayEmpty(rows)) {
    return bodyText(h).children('No openings match these filters.');
  }
  return h.table
    .attr('aria-label', `${company.name} jobs`)
    .class('w-full border-collapse text-label')
    .children(
      h.thead.children(
        h.tr.children(
          ['Title', 'Place', 'Workplace', 'Pay', 'Actions'].map((col) =>
            h.th.key(col).attr('scope', 'col').class(tableCell).children(col),
          ),
        ),
      ),
      h.tbody.children(
        rows.map((opening) => {
          const trackKey = ScreenModel.openingKey({ boardId, id: opening.id });
          const trackedId = state.tracked[trackKey];
          const href = trackedId ? Studio.studioPaths.job(trackedId) : Work.safeLink(opening.url);
          return h.tr.key(opening.id).children(
            h.td
              .class(tableCell)
              .children(
                href
                  ? h.a.attr('href', href).class(Work.linkStyle).children(opening.title)
                  : opening.title,
              ),
            h.td.class(tableCell).children(opening.place),
            h.td.class(tableCell).children(opening.workplace ?? ''),
            h.td.class(tableCell).children(opening.pay ?? ''),
            h.td.class(tableCell).children(
              trackedId
                ? 'Found'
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
            ),
          );
        }),
      ),
    );
}

function previewMatchRows(
  h: Html.H<Msg>,
  matches: Search.BoardCompanySearchResult,
  knownNames: State['knownNames'],
  companies: ReadonlyArray<Query.CompanySummary>,
) {
  return matches.matches.map((match) => {
    const matched = companies.find((item) => item.board?.url === match.boardUrl);
    const name = matched?.name || knownNames[match.boardUrl] || match.boardId;
    return h.tr.key(`match-${match.boardId}`).children(
      h.td
        .attr('colspan', '6')
        .class(tableCell)
        .children(
          h.div.class('flex flex-col gap-1').children(
            h.div
              .class('font-medium')
              .children(
                matched
                  ? h.a
                      .attr('href', Studio.studioPaths.company(matched.id))
                      .class(Work.linkStyle)
                      .children(name)
                  : bodyText(h).children(name),
              ),
            match.sampleOpenings.map((sample) =>
              Typography.muted(h)
                .key(sample.id)
                .children([sample.title, sample.place, sample.pay].filter(Boolean).join(' · ')),
            ),
          ),
        ),
    );
  });
}

function expandedJobsRow(
  h: Html.H<Msg>,
  company: Query.CompanySummary,
  boardUrl: string,
  state: State,
) {
  return h.tr.key(`${company.id}-jobs`).children(
    h.td
      .attr('colspan', '6')
      .class(tableCell)
      .children(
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

function companyWatchCell(
  h: Html.H<Msg>,
  company: Query.CompanySummary,
  boardUrl: string,
  pending: boolean,
) {
  const canWatch = Boolean(company.watch || Boards.boardOf(boardUrl));
  const watchLabel = company.watch ? 'Stop watching' : 'Watch';
  return h.td.class(`${tableCell} w-36 whitespace-nowrap`).children(
    canWatch &&
      button(h, {
        variant: 'secondary',
        label: watchLabel,
        accessibleName: `${watchLabel} ${company.name}`,
        className: 'min-w-32',
        disabled: pending,
        onPress: Message.WatchChanged({
          id: company.id,
          name: company.name,
          boardUrl,
          watchId: company.watch?.id ?? '',
        }),
      }),
  );
}

function companyRow(h: Html.H<Msg>, company: Query.CompanySummary, state: State) {
  const isExpanded = state.expanded.includes(company.id);
  const boardUrl = company.board?.url ?? '';
  const provider = company.board?.provider ?? '';
  const expandLabel = isExpanded ? 'Collapse' : 'Expand';
  const row = h.tr.key(company.id).children(
    h.td.class(tableCell).children(
      h.div.class('flex items-start gap-2').children(
        company.board &&
          button(h, {
            variant: 'ghost',
            size: 'sm',
            label: expandLabel,
            accessibleName: `${expandLabel} jobs for ${company.name}`,
            className: 'min-w-20',
            onPress: Message.Expanded({ companyId: company.id, boardUrl, provider }),
          }).attr('aria-expanded', isExpanded ? 'true' : 'false'),
        h.div
          .class('min-w-0')
          .children(
            h.a
              .attr('href', Studio.studioPaths.company(company.id))
              .class(Work.linkStyle)
              .children(company.name),
            company.domain && Typography.muted(h).children(company.domain),
          ),
      ),
    ),
    h.td.class(tableCell).children(company.metadata?.sector || '—'),
    h.td
      .class(tableCell)
      .children(Metadata.sizeBandShortLabels[company.metadata?.sizeBand ?? 'unknown']),
    h.td.class(tableCell).children(String(company.summary?.totalOpenings ?? '—')),
    h.td.class(tableCell).children(String(company.jobCount)),
    companyWatchCell(h, company, boardUrl, state.pending),
  );
  return isExpanded ? [row, expandedJobsRow(h, company, boardUrl, state)] : [row];
}

export function directoryTable(
  h: Html.H<Msg>,
  page: typeof Query.companiesPage.Type,
  state: State,
  matches: Search.BoardCompanySearchResult | null,
) {
  const { sort, dir, knownNames } = state;
  return h.div.class('overflow-x-auto').children(
    h.table
      .attr('aria-label', 'Company directory')
      .class('w-full border-collapse text-label')
      .children(
        h.thead.children(
          h.tr.children(
            sortableHeader(h, 'Company', 'name', sort, dir),
            h.th.key('Sector').attr('scope', 'col').class(tableCell).children('Sector'),
            sortableHeader(h, 'Size', 'size', sort, dir),
            h.th.key('Openings').attr('scope', 'col').class(tableCell).children('Openings'),
            h.th.key('Tracked jobs').attr('scope', 'col').class(tableCell).children('Tracked jobs'),
            h.th
              .key('Actions')
              .attr('scope', 'col')
              .class(`${tableCell} w-36 whitespace-nowrap`)
              .children('Actions'),
          ),
        ),
        h.tbody.children(
          ...(matches && Array.isReadonlyArrayNonEmpty(matches.matches)
            ? previewMatchRows(h, matches, knownNames, page.companies)
            : []),
          ...page.companies.flatMap((company) => companyRow(h, company, state)),
        ),
      ),
  );
}
