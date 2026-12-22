import * as Studio from '@features/studio/gate';
import * as Openings from '@features/studio/model/company-openings-table.model';
import * as Screen from '@features/studio/model/company-screen';
import * as Work from '@features/studio/web/jobs';
import { button } from '@repo/design-system/ui/web/button';
import { field } from '@repo/design-system/ui/web/field';
import { heading as designHeading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Guide from '@repo/jobs/contract/apply-guide';
import * as Boards from '@repo/jobs/contract/boards';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import type * as Query from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, action } = Screen;
type Msg = typeof Message.Type;
type Detail = typeof Query.companyDetail.Type;
type State = typeof Screen.definition.model.Type;
const column = 'border-b border-line px-3 py-2 text-start align-top';
const heading = (h: Html.H<Msg>, title: string) => designHeading(h, 2).children(title);

function companyMetadata(h: Html.H<Msg>, company: Query.CompanySummary) {
  const { metadata } = company;
  const employeeCount = metadata?.employees ?? 0;
  return h.div
    .class('flex flex-col gap-1')
    .children(
      metadata &&
        bodyText(h).children(
          [metadata.sector, Metadata.sizeBandLabels[metadata.sizeBand], metadata.headquarters]
            .filter(Boolean)
            .join(' · '),
        ),
      employeeCount > 0 &&
        Typography.muted(h).children(
          `${employeeCount.toLocaleString('en-US')} employees${metadata?.year ? ` in ${metadata.year}` : ''}`,
        ),
      company.summary &&
        Typography.muted(h).children(
          `${company.summary.totalOpenings} openings · ${company.summary.sweOpenings} software roles · Checked ${company.summary.checkedAt.slice(0, 10)}`,
        ),
    );
}

function providerJobsLabel(provider: string) {
  const known = Object.entries(Boards.providerNames).find(([key]) => key === provider)?.[1];
  const label =
    known ?? (provider ? `${provider[0]?.toUpperCase() ?? ''}${provider.slice(1)}` : 'Board');
  return `${label} jobs`;
}

function organization(h: Html.H<Msg>, company: Query.CompanySummary, busy: boolean) {
  const board = Work.safeLink(company.board?.url ?? '');
  const careers = Work.safeLink(company.careers);
  const companyBoard = Screen.boardUrlOf(company);
  return h.section.class('flex flex-col gap-3 border-b border-line pb-4').children(
    heading(h, 'Organization'),
    company.watched && Typography.muted(h).children('Watching in Studio'),
    h.div.class('flex flex-wrap gap-4').children(
      company.domain &&
        h.a
          .attr('href', Work.safeLink(`https://${company.domain}`))
          .class(Work.linkStyle)
          .children(company.domain),
      careers &&
        careers !== board &&
        h.a.attr('href', careers).class(Work.linkStyle).children('Careers'),
      board &&
        h.a
          .attr('href', board)
          .class(Work.linkStyle)
          .children(providerJobsLabel(company.board?.provider ?? '')),
      (company.watch || companyBoard) &&
        button(h, {
          variant: 'secondary',
          label: company.watched ? 'Stop watching' : 'Watch company',
          disabled: busy,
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
    !careers && !board && Typography.muted(h).children('No careers page or job board on file.'),
    companyMetadata(h, company),
  );
}

function openingRows(
  h: Html.H<Msg>,
  rows: ReadonlyArray<Openings.CompanyOpeningRow>,
  companyName: string,
  boardUrl: string,
  busy: boolean,
) {
  return h.div
    .key('opening-rows')
    .class('overflow-x-auto')
    .children(
      h.table
        .attr('aria-label', 'Company openings')
        .class('w-full border-collapse text-label')
        .children(
          h.thead.children(
            h.tr.children(
              ['Title', 'Place', 'Department', 'Workplace', 'Listed', 'Pay', 'Actions'].map(
                (item) => h.th.key(item).attr('scope', 'col').class(column).children(item),
              ),
            ),
          ),
          h.tbody.children(
            rows.map((item) => {
              const href = item.studioJobId
                ? Studio.studioPaths.job(item.studioJobId)
                : Work.safeLink(item.url);
              return h.tr.key(item.id).children(
                h.td
                  .class(column)
                  .children(
                    href
                      ? h.a.attr('href', href).class(Work.linkStyle).children(item.title)
                      : item.title,
                  ),
                h.td.class(column).children(item.place),
                h.td.class(column).children(item.department),
                h.td.class(column).children(item.workplace),
                h.td.class(column).children(item.postedAt ? item.postedAt.slice(0, 10) : 'Unknown'),
                h.td.class(column).children(item.pay),
                h.td.class(column).children(
                  item.studioJobId
                    ? 'In Jobs'
                    : button(h, {
                        variant: 'secondary',
                        label: 'Add to Jobs',
                        disabled: busy,
                        onPress: Message.Acted({
                          action: action.Track({
                            boardUrl,
                            openingId: item.id,
                            company: companyName,
                            title: item.title,
                            place: item.place,
                            url: item.url,
                          }),
                        }),
                      }),
                ),
              );
            }),
          ),
        ),
    );
}

function openingFilters(
  h: Html.H<Msg>,
  rows: ReadonlyArray<Openings.CompanyOpeningRow>,
  filters: State['filters'],
) {
  const options = (name: 'department' | 'workplace', label: string) =>
    Work.selectField(
      h,
      label,
      filters[name],
      [{ value: '', label: 'Any' }, ...Openings.openingChoices(rows, name)],
      (value) => Message.Filtered({ field: name, value }),
    );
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
      options('department', 'Department'),
      options('workplace', 'Workplace'),
      Work.selectField(h, 'Sort openings', filters.order, Openings.openingOrders, (value) => {
        const order = Openings.openingOrders.find((item) => item.value === value)?.value;
        return order ? Message.Sorted({ order }) : undefined;
      }),
      Work.selectField(h, 'Listed', filters.listed, Openings.listedPeriods, (value) => {
        const listed = Openings.listedPeriods.find((item) => item.value === value)?.value;
        return listed === undefined ? undefined : Message.Listed({ listed });
      }),
      button(h, { variant: 'secondary', label: 'Clear filters', onPress: Message.Reset() }),
    );
}

function livePagination(h: Html.H<Msg>, page: ReturnType<typeof Openings.openingsPage>) {
  return h.nav
    .attr('aria-label', 'Openings pagination')
    .class('flex flex-wrap gap-2')
    .children(
      button(h, {
        variant: 'secondary',
        label: 'Previous openings',
        disabled: page.page === 0,
        onPress: Message.OpeningsPaged({ page: page.page - 1 }),
      }),
      button(h, {
        variant: 'secondary',
        label: 'Next openings',
        disabled: page.page + 1 >= page.pageCount,
        onPress: Message.OpeningsPaged({ page: page.page + 1 }),
      }),
    );
}

function openingsHeading(h: Html.H<Msg>, url: string, failed: boolean, pending: boolean) {
  return h.div.class('flex flex-wrap items-center justify-between gap-3').children(
    heading(h, 'Current openings'),
    url &&
      button(h, {
        variant: 'secondary',
        label: failed ? 'Try again' : 'Refresh',
        accessibleName: failed ? 'Try again' : 'Refresh openings',
        disabled: pending,
        onPress: Message.Refreshed(),
      }),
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
    return board.openings.map((opening) => ({ ...opening, pay: opening.pay ?? '' }));
  }
  return detail.jobs.filter((job) => job.listed).map((job) => ({ ...job, studioJobId: job.id }));
}

function liveOpenings(
  h: Html.H<Msg>,
  detail: Detail,
  state: State,
  url: string,
  companyId: string,
) {
  const ready = Screen.boardReadKey(companyId, url, state.boardRevision) === state.boardKey;
  const failed = ready && state.boardFailed;
  const pending = Boolean(url && !ready);
  const source = openingRowsSource(detail, state.live, url);
  const hasSource = Array.isReadonlyArrayNonEmpty(source);
  const boardEmpty = Boolean(state.live && !hasSource && !failed);
  const rows = Openings.matchingOpenings(source, state.filters, state.now);
  const page = Openings.openingsPage(rows, state.openingsPage);
  return h.section
    .class('flex min-h-96 flex-col gap-4')
    .children(
      openingsHeading(h, url, failed, pending),
      failed &&
        bodyText(h)
          .attr('role', 'alert')
          .children('The job board is unavailable. Try again or visit the employer’s jobs page.'),
      pending && !state.live && Work.listSkeleton(h),
      !url &&
        !hasSource &&
        bodyText(h).children('Studio has no tracked openings for this company.'),
      boardEmpty && bodyText(h).children('The employer currently lists no openings on this board.'),
      hasSource && openingFilters(h, source, state.filters),
      hasSource &&
        Array.isReadonlyArrayEmpty(rows) &&
        bodyText(h).children('No openings match these filters.'),
      Array.isReadonlyArrayNonEmpty(page.rows) &&
        openingRows(h, page.rows, detail.company.name, url, state.pending),
      page.pageCount > 1 && livePagination(h, page),
    );
}

function guideAndContacts(h: Html.H<Msg>, detail: Detail, pending: boolean) {
  const { company, companyApplyGuide: guide, contacts } = detail;
  const form = Work.safeLink(guide?.externalUrl ?? '');
  return h.div.class('flex flex-col gap-5').children(
    h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
      heading(h, 'How to apply'),
      guide?.snippet &&
        h.div.class('whitespace-pre-wrap').children(bodyText(h).children(guide.snippet)),
      guide?.email &&
        h.a
          .attr('href', `mailto:${encodeURIComponent(guide.email)}`)
          .class(Work.linkStyle)
          .children(guide.email),
      form && h.a.attr('href', form).class(Work.linkStyle).children('Open application form'),
      guide &&
        Array.isReadonlyArrayNonEmpty(guide.artifacts) &&
        bodyText(h).children(
          guide.artifacts.map((item) => Guide.applyArtifactLabels[item]).join(' · '),
        ),
      guide?.lastProblem && Typography.muted(h).children(guide.lastProblem),
      button(h, {
        variant: 'secondary',
        label: 'Check how to apply',
        disabled: pending,
        className: 'self-start',
        onPress: Message.Acted({
          action: action.Guide({
            company: company.name,
            careersUrl: Work.safeLink(company.careers) ?? '',
          }),
        }),
      }),
    ),
    h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
      heading(h, 'Company contacts'),
      Array.isReadonlyArrayEmpty(contacts) && bodyText(h).children('No contacts recorded.'),
      h.div.attrs({ role: 'list' }).children(
        contacts.map((contact) =>
          h.div
            .key(contact.id)
            .attrs({ role: 'listitem' })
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
    ),
  );
}

export const CompanyScreen = Html.component(Screen.definition)
  .make({
    ...Screen.logic,
    view: (h, state) => {
      const current =
        state.key ===
        Screen.companyKey(h.props.companyId, Screen.companyHistory(h.props.companyId, state));
      const detail = current ? state.detail : null;
      const problem = current ? state.problem : '';
      const company = detail?.company;
      return h.main.class('workspace-collection').children(
        h.header
          .class('workspace-header')
          .children(
            h.a
              .attr('href', Studio.studioPaths.companies)
              .class(Work.linkStyle)
              .children('Companies'),
            Typography.h1(h).children(company?.name || 'Company'),
          ),
        Work.liveStatus(h, problem || state.status),
        problem &&
          button(h, {
            variant: 'secondary',
            label: 'Try again',
            className: 'self-start',
            onPress: Message.Retried(),
          }),
        !detail && !problem && Work.listSkeleton(h),
        detail &&
          h.div
            .key('company-detail')
            .class('flex flex-col gap-6')
            .children(
              organization(h, detail.company, state.pending),
              h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
                heading(h, 'Tracked jobs'),
                h.div.attrs({ role: 'list' }).children(
                  detail.jobs.map((job) =>
                    h.div
                      .key(job.id)
                      .attrs({ role: 'listitem' })
                      .class('border-b border-line py-3')
                      .children(
                        h.a
                          .attr('href', Studio.studioPaths.job(job.id))
                          .class(Work.linkStyle)
                          .children(job.title || 'Untitled job'),
                        Typography.muted(h).children(
                          [job.stage, job.place].filter(Boolean).join(' · '),
                        ),
                      ),
                  ),
                ),
                Array.isReadonlyArrayEmpty(detail.jobs) &&
                  bodyText(h).children('No jobs tracked for this company.'),
                Work.cursorControls(h, state.history, detail.nextCursor, (forward) =>
                  Message.ChangedPage({ forward }),
                ),
              ),
              guideAndContacts(h, detail, state.pending),
              liveOpenings(h, detail, state, Screen.boardUrlOf(detail.company), h.props.companyId),
            ),
      );
    },
  })
  .pipe(Component.provide(Screen.layers));
